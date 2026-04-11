param(
  [switch]$Create,
  [string]$PlanPath = $(Join-Path (Split-Path -Parent $PSScriptRoot) "docs\plans\2026-04-10-picture-book-shelf-plan.md"),
  [string]$OutputDir = $(Join-Path (Split-Path -Parent $PSScriptRoot) "docs\issues\2026-04-10-picture-book-shelf")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $PlanPath)) {
  throw "Plan file not found: $PlanPath"
}

$plan = Get-Content -LiteralPath $PlanPath -Raw -Encoding UTF8
$sectionHeader = '## GitHub Issue '
$sectionStart = $plan.IndexOf($sectionHeader)

if ($sectionStart -lt 0) {
  throw "Template section not found in plan: $sectionHeader"
}

$templateSection = $plan.Substring($sectionStart)
$backtick = [char]96
$backtickEscaped = [regex]::Escape([string]$backtick)
$fenceEscaped = [regex]::Escape(([string]$backtick * 3))
$pattern =
  "(?ms)^###\s+([A-Z]-\d+)\s*\r?\n\r?\n\*\*Title\*\*\r?\n" +
  $backtickEscaped + "([^" + $backtickEscaped + "]+)" + $backtickEscaped +
  "\r?\n\r?\n\*\*Body\*\*\r?\n\r?\n" + $fenceEscaped + "md\r?\n(.*?)\r?\n" + $fenceEscaped
$matches = [regex]::Matches($templateSection, $pattern)

if ($matches.Count -eq 0) {
  throw "No issue templates found under: $sectionHeader"
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$generated = foreach ($match in $matches) {
  $issueId = $match.Groups[1].Value
  $title = $match.Groups[2].Value.Trim()
  $body = $match.Groups[3].Value.Trim()
  $bodyPath = Join-Path $OutputDir ("{0}.md" -f $issueId.ToLower())

  Set-Content -LiteralPath $bodyPath -Value $body -Encoding UTF8

  [pscustomobject]@{
    Id = $issueId
    Title = $title
    BodyPath = $bodyPath
  }
}

if (-not $Create) {
  Write-Host ("Generated {0} issue bodies in: {1}" -f $generated.Count, $OutputDir)
  Write-Host ""
  Write-Host "Run these commands to create issues:"
  Write-Host ""

  foreach ($item in $generated) {
    Write-Host ("gh issue create --title ""{0}"" --body-file ""{1}""" -f $item.Title, $item.BodyPath)
  }

  exit 0
}

foreach ($item in $generated) {
  Write-Host ("Creating {0}: {1}" -f $item.Id, $item.Title)
  gh issue create --title $item.Title --body-file $item.BodyPath
}
