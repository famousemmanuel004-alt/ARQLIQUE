$ErrorActionPreference = "Continue"

$Root = (Get-Location).Path
$Out = Join-Path $Root "acadence-audit"
$SourceCopy = Join-Path $Out "source"

New-Item -ItemType Directory -Force -Path $Out | Out-Null
New-Item -ItemType Directory -Force -Path $SourceCopy | Out-Null

$Report = Join-Path $Out "project-audit.txt"

"ACADENCE PROJECT AUDIT" | Set-Content $Report
"Generated: $(Get-Date)" | Add-Content $Report
"Project root: $Root" | Add-Content $Report

"`r`n========== GIT STATUS ==========" | Add-Content $Report
git status --short 2>&1 | Add-Content $Report
git branch --show-current 2>&1 | Add-Content $Report

"`r`n========== TOP-LEVEL FILES ==========" | Add-Content $Report
Get-ChildItem -Force -File |
    Select-Object Name, Length, LastWriteTime |
    Format-Table -AutoSize |
    Out-String -Width 220 |
    Add-Content $Report

"`r`n========== PROJECT FILE INVENTORY ==========" | Add-Content $Report

$ExcludedDirs = @(
    ".git",
    "node_modules",
    ".next",
    "dist",
    "build",
    "coverage",
    ".vercel",
    ".turbo",
    "acadence-audit",
    ".expo"
)

$AllowedExtensions = @(
    ".ts", ".tsx", ".js", ".jsx",
    ".sql", ".json", ".md",
    ".html", ".css", ".scss",
    ".yaml", ".yml", ".toml",
    ".prisma"
)

$Files = Get-ChildItem $Root -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
        $relative = $_.FullName.Substring($Root.Length).TrimStart('\')
        $parts = $relative -split '\\'

        ($parts | Where-Object { $ExcludedDirs -contains $_ }).Count -eq 0 -and
        $AllowedExtensions -contains $_.Extension.ToLower() -and
        $_.Name -notmatch '(^\.env|secret|credential|private.key|service.role|service_role|id_rsa)' -and
        $_.FullName -notmatch '\\supabase\\\.temp\\'
    }

$Files |
    ForEach-Object {
        $_.FullName.Substring($Root.Length).TrimStart('\')
    } |
    Sort-Object |
    Add-Content $Report

"`r`n========== PACKAGE CONFIGURATION ==========" | Add-Content $Report

$Package = Join-Path $Root "package.json"

if (Test-Path $Package) {
    Get-Content $Package | Add-Content $Report
} else {
    "No root package.json found." | Add-Content $Report
}

"`r`n========== SUPABASE CONFIGURATION ==========" | Add-Content $Report

$Config = Join-Path $Root "supabase\config.toml"

if (Test-Path $Config) {
    Get-Content $Config | Add-Content $Report
}

"`r`n========== LOCAL MIGRATION HISTORY ==========" | Add-Content $Report

$MigrationDir = Join-Path $Root "supabase\migrations"

if (Test-Path $MigrationDir) {
    Get-ChildItem $MigrationDir -File -Filter "*.sql" |
        Sort-Object Name |
        Select-Object Name, Length, LastWriteTime |
        Format-Table -AutoSize |
        Out-String -Width 220 |
        Add-Content $Report
}

"`r`n========== SELECTED SOURCE FILE CONTENTS ==========" |
    Add-Content $Report

$PriorityPatterns = @(
    '*nest*',
    '*enroll*',
    '*academic*',
    '*transcript*',
    '*graduat*',
    '*progress*',
    '*assess*',
    '*learn*',
    '*verify*',
    '*student*',
    '*studio*'
)

$PriorityFiles = $Files | Where-Object {
    $name = $_.Name.ToLower()
    $relative = $_.FullName.Substring($Root.Length).TrimStart('\').ToLower()

    ($PriorityPatterns | Where-Object {
        $name -like $_
    }).Count -gt 0 -or
    $relative -match 'supabase\\functions\\api\\'
}

$PriorityFiles = $PriorityFiles |
    Sort-Object FullName -Unique |
    Select-Object -First 100

foreach ($File in $PriorityFiles) {
    "`r`n--- FILE: $($File.FullName.Substring($Root.Length).TrimStart('\')) ---" |
        Add-Content $Report

    try {
        Get-Content $File.FullName -Raw -ErrorAction Stop |
            Add-Content $Report
    } catch {
        "[Unable to read this file as text.]" | Add-Content $Report
    }
}

"`r`n========== COPYING SOURCE FILES ==========" | Add-Content $Report

foreach ($File in $Files) {
    $Relative = $File.FullName.Substring($Root.Length).TrimStart('\')
    $Destination = Join-Path $SourceCopy $Relative
    $DestinationDir = Split-Path $Destination -Parent

    New-Item -ItemType Directory -Force -Path $DestinationDir |
        Out-Null

    Copy-Item $File.FullName $Destination -Force
}

$Zip = Join-Path $Root "acadence-audit.zip"

if (Test-Path $Zip) {
    Remove-Item $Zip -Force
}

Compress-Archive -Path (Join-Path $Out "*") -DestinationPath $Zip -CompressionLevel Optimal

Write-Host ""
Write-Host "ACADENCE AUDIT COMPLETED" -ForegroundColor Green
Write-Host "Audit report: $Report"
Write-Host "Source archive: $Zip"
Write-Host ""
Write-Host "Review the archive before sharing it."