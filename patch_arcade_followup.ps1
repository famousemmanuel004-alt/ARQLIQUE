$ErrorActionPreference = "Stop"

$path = "supabase\functions\api\arcade.ts"
$source = Get-Content $path -Raw

Copy-Item $path "$path.followup.bak" -Force

# Add account-level quota helpers if they do not already exist.
if (-not $source.Contains("async function beginGeneralChatQuota(")) {
    $helpers = @'

async function beginGeneralChatQuota(
  db: ReturnType<typeof getAdminClient>,
  userId: string,
  estimatedTokens: number,
): Promise<string> {
  const { data, error } = await db.rpc(
    "arcade_reserve_general_chat_quota",
    {
      p_user_id: userId,
      p_estimated_tokens: estimatedTokens,
    },
  );

  if (error) {
    console.error("ARCADE general-chat quota reservation failed:", error);
    throw new Error("Unable to reserve general-chat quota.");
  }

  if (typeof data !== "string" || !data) {
    throw new Error("Invalid general-chat quota reservation.");
  }

  return data;
}

async function finishGeneralChatQuota(
  db: ReturnType<typeof getAdminClient>,
  reservationId: string,
  actualTokens: number,
): Promise<void> {
  const { data, error } = await db.rpc(
    "arcade_finish_general_chat_quota",
    {
      p_reservation_id: reservationId,
      p_actual_tokens: Math.max(0, Math.floor(actualTokens)),
    },
  );

  if (error) {
    console.error("ARCADE general-chat quota finalization failed:", error);
    throw new Error("Unable to finalize general-chat quota.");
  }

  if (data !== true && data !== false) {
    throw new Error("Invalid general-chat quota finalization result.");
  }
}

'@

    $pattern = '(?m)^export\s+(?:async\s+)?function\s+handleArcadeRoute\b'
    if ($source -notmatch $pattern) {
        throw "Could not locate handleArcadeRoute. File not changed."
    }

    $source = [regex]::Replace(
        $source,
        $pattern,
        ($helpers + '$0'),
        1
    )
}

# Make institution filters null-aware for both types of conversations.
$source = $source.Replace(
    '.eq("institution_id", institutionId)',
    '.filter("institution_id", institutionId ? "eq" : "is", institutionId)'
)

Set-Content -Path $path -Value $source -NoNewline
Write-Host "Added quota helpers and null-aware institution filters."
Write-Host "Backup: arcade.ts.followup.bak"