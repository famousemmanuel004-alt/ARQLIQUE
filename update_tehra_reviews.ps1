$ErrorActionPreference = 'Stop'

$p = 'supabase\functions\api\tehra.ts'

if (-not (Test-Path $p)) {
    Write-Host 'ERROR: TEHRA API file not found.'
    exit 1
}

$s = [System.IO.File]::ReadAllText((Resolve-Path $p))

$marker = 'if (routeKey === "POST /api/v1/tehra/reviews")'
$start = $s.IndexOf($marker)

if ($start -lt 0) {
    Write-Host 'ERROR: POST review handler not found.'
    Write-Host 'No changes made.'
    exit 1
}

if ($s.IndexOf($marker, $start + $marker.Length) -ge 0) {
    Write-Host 'ERROR: Multiple review handlers found.'
    Write-Host 'No changes made.'
    exit 1
}

$returnIndex = $s.IndexOf('return null;', $start)

if ($returnIndex -lt 0) {
    Write-Host 'ERROR: Could not find the end of the API routes.'
    Write-Host 'No changes made.'
    exit 1
}

$end = $s.LastIndexOf('  }', $returnIndex)

if ($end -le $start) {
    Write-Host 'ERROR: Could not safely identify the handler boundary.'
    Write-Host 'No changes made.'
    exit 1
}

$replacement = @'
if (routeKey === "POST /api/v1/tehra/reviews") {
    const body = await readJsonBody(req);

    if (!isUuid(body.campaign_id)) {
      throw badRequest("A valid campaign_id is required.");
    }

    const submissionNotes = optionalText(
      body.submission_notes,
      "submission_notes",
      5000,
    );

    const { data: reviewId, error } = await supabase.rpc(
      "tehra_submit_campaign_for_review",
      {
        p_campaign_id: body.campaign_id,
        p_submission_notes: submissionNotes ?? null,
      },
    );

    if (error) {
      databaseError("submit campaign for review", error);
    }

    return success(
      {
        review_id: reviewId,
        status: "pending_review",
      },
      "Campaign submitted for review.",
    );
  }
'@

$replacement = '  ' + $replacement.TrimStart()

$backup = "$p.before-review-rpc.bak"

if (-not (Test-Path $backup)) {
    Copy-Item -LiteralPath $p -Destination $backup
}

$new = $s.Substring(0, $start) +
       $replacement +
       $s.Substring($end + 3)

[System.IO.File]::WriteAllText(
    (Resolve-Path $p).Path,
    $new,
    [System.Text.UTF8Encoding]::new($false)
)

Write-Host 'SUCCESS: TEHRA review handler updated.'
Write-Host "Backup: $backup"