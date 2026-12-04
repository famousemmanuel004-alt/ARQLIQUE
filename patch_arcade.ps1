$ErrorActionPreference = "Stop"

$path = "supabase\functions\api\arcade.ts"
$source = Get-Content $path -Raw

function Replace-Required([string]$Old, [string]$New, [string]$Label) {
    $script:source = $script:source.Replace($Old, $New)
    if ($script:source -eq $null) {
        throw "Patch failed: $Label"
    }
}

# Back up the current implementation.
Copy-Item $path "$path.pre-general-chat.bak" -Force

# Make institution_id optional while retaining validation of the message.
$old = @'
  const institutionId =
    typeof body.institution_id === "string"
      ? body.institution_id
      : "";

  const message =
    typeof body.message === "string"
      ? body.message.trim()
      : "";

  if (!institutionId) {
    throw badRequest("institution_id is required.");
  }
'@

$new = @'
  const institutionId =
    typeof body.institution_id === "string" &&
    body.institution_id.trim().length > 0
      ? body.institution_id.trim()
      : null;

  const message =
    typeof body.message === "string"
      ? body.message.trim()
      : "";
'@

if (-not $source.Contains($old)) {
    throw "Could not match institution validation. No patch applied."
}
$source = $source.Replace($old, $new)

# Only institution-scoped requests require institution authorization.
$old = '  await requireInstitutionAccess(user.id, institutionId);'
$new = @'
  if (institutionId) {
    await requireInstitutionAccess(user.id, institutionId);
  }
'@
if (-not $source.Contains($old)) {
    throw "Could not match authorization check."
}
$source = $source.Replace($old, $new)

# Use the correct accounting path for each request type.
$old = @'
  const accountingRequestId = await beginArcadeAccounting(
    db,
    institutionId,
    user.id,
    estimatedTokens,
  );
'@

$new = @'
  const generalChatReservationId = institutionId
    ? null
    : await beginGeneralChatQuota(db, user.id, estimatedTokens);

  const accountingRequestId = institutionId
    ? await beginArcadeAccounting(
        db,
        institutionId,
        user.id,
        estimatedTokens,
      )
    : null;
'@

if (-not $source.Contains($old)) {
    throw "Could not match accounting reservation block."
}
$source = $source.Replace($old, $new)

# Keep the existing institution-scoped failure accounting.
$old = @'
      await finishArcadeAccounting(
        db,
        accountingRequestId,
        "failed",
        null,
        null,
        {},
        "provider_request_failed",
      );
'@

$new = @'
      if (accountingRequestId) {
        await finishArcadeAccounting(
          db,
          accountingRequestId,
          "failed",
          null,
          null,
          {},
          "provider_request_failed",
        );
      } else if (generalChatReservationId) {
        await finishGeneralChatQuota(
          db,
          generalChatReservationId,
          0,
        );
      }
'@

if (-not $source.Contains($old)) {
    throw "Could not match failure accounting block."
}
$source = $source.Replace($old, $new)

# Preserve institution accounting on success.
$old = @'
    await finishArcadeAccounting(
    db,
    accountingRequestId,
    "completed",
    providerId,
    modelId,
    result.usage,
  );
'@

$new = @'
  if (accountingRequestId) {
    await finishArcadeAccounting(
      db,
      accountingRequestId,
      "completed",
      providerId,
      modelId,
      result.usage,
    );
  } else if (generalChatReservationId) {
    const usage = result.usage;
    const actualTokens =
      Number(usage.total_tokens ?? usage.totalTokens) ||
      (
        Number(usage.prompt_tokens ?? usage.input_tokens) +
        Number(usage.completion_tokens ?? usage.output_tokens)
      ) ||
      estimatedTokens;

    await finishGeneralChatQuota(
      db,
      generalChatReservationId,
      Math.max(0, Math.floor(actualTokens)),
    );
  }
'@

if (-not $source.Contains($old)) {
    throw "Could not match success accounting block."
}
$source = $source.Replace($old, $new)

# Do not write the file unless every expected block was found.
Set-Content -Path $path -Value $source -NoNewline

Write-Host "Patched ARCADE accounting and optional institution validation."
Write-Host "Backup: $path.pre-general-chat.bak"
Write-Host "Conversation queries still require null-institution filtering."