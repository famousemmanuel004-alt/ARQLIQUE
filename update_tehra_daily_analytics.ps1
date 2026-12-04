$ErrorActionPreference = "Stop"

$path = Join-Path (Get-Location) "supabase\functions\api\tehra.ts"

if (-not (Test-Path $path)) {
throw "ERROR: supabase\functions\api\tehra.ts was not found."
}

$source = [System.IO.File]::ReadAllText($path)

$route = '"GET /api/v1/tehra/analytics/daily"'
$marker = '// Daily campaign performance analytics'

if (-not $source.Contains($route)) {
throw "ERROR: The daily analytics route is missing from supportedRoutes. Add it before running this script."
}

if ($source.Contains($marker)) {
throw "STOPPED: The daily analytics handler already exists. No changes made."
}

$handler = @'
// Daily campaign performance analytics
if (
method === "GET" &&
path === "/api/v1/tehra/analytics/daily"
) {
const advertiserId = url.searchParams.get("advertiser_id");
const campaignId = url.searchParams.get("campaign_id");
const startDate = url.searchParams.get("start_date");
const endDate = url.searchParams.get("end_date");

```
if (advertiserId && !isUuid(advertiserId)) {
  return badRequest("Invalid advertiser_id.");
}

if (campaignId && !isUuid(campaignId)) {
  return badRequest("Invalid campaign_id.");
}

const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

if (startDate && !validDate(startDate)) {
  return badRequest("Invalid start_date. Use YYYY-MM-DD.");
}

if (endDate && !validDate(endDate)) {
  return badRequest("Invalid end_date. Use YYYY-MM-DD.");
}

if (startDate && endDate && startDate > endDate) {
  return badRequest("start_date must not be after end_date.");
}

let query = supabase
  .from("tehra_campaign_daily_performance")
  .select("*")
  .order("activity_date", { ascending: false })
  .limit(1000);

if (advertiserId) {
  query = query.eq("advertiser_id", advertiserId);
}

if (campaignId) {
  query = query.eq("campaign_id", campaignId);
}

if (startDate) {
  query = query.gte("activity_date", startDate);
}

if (endDate) {
  query = query.lte("activity_date", endDate);
}

const { data, error } = await query;

if (error) {
  databaseError("retrieve daily campaign analytics", error);
}

return success({
  daily_performance: data ?? [],
  count: data?.length ?? 0,
});
```

}

'@

# Insert before the final fallback return null;.

$anchor = "return null;"
$position = $source.LastIndexOf($anchor, [System.StringComparison]::Ordinal)

if ($position -lt 0) {
throw "ERROR: Final return null; was not found. No changes made."
}

# Verify the final fallback is inside the expected handler.

$functionStart = $source.LastIndexOf(
"export async function handleTehraRoute",
$position,
[System.StringComparison]::Ordinal
)

if ($functionStart -lt 0) {
throw "ERROR: Could not locate handleTehraRoute. No changes made."
}

$backup = "$path.before-daily-analytics.bak"
Copy-Item -LiteralPath $path -Destination $backup -Force

$updated = $source.Insert($position, $handler)

[System.IO.File]::WriteAllText(
$path,
$updated,
[System.Text.UTF8Encoding]::new($false)
)

Write-Host ""
Write-Host "SUCCESS: Daily analytics handler inserted." -ForegroundColor Green
Write-Host "Backup: $backup"
Write-Host "File: $path"

