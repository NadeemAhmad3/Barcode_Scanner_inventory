# Nightly MySQL Backup Script for StockFlow Inventory (UTF-8 safe)
param(
  [string]$DbHost = "127.0.0.1",
  [int]$DbPort = 3307,
  [string]$DbUser = "root",
  [string]$DbPassword = $env:DB_PASSWORD,
  [string]$DbName = "stockflow_inventory",
  [string]$OutDir = "$PSScriptRoot\..\backups",
  [int]$KeepDays = 14
)

if (!(Test-Path $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir | Out-Null
}

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupFile = Join-Path $OutDir "${DbName}_${Timestamp}.sql"

$argsList = @(
  "-h", $DbHost,
  "-P", $DbPort,
  "-u", $DbUser,
  "--single-transaction",
  "--routines",
  "--triggers",
  "--default-character-set=utf8mb4",
  "--result-file=$BackupFile",
  $DbName
)

if ($DbPassword) {
  $env:MYSQL_PWD = $DbPassword
}

try {
  & mysqldump @argsList
  if ($LASTEXITCODE -ne 0) {
    throw "mysqldump failed with exit code $LASTEXITCODE"
  }
  Write-Output "Backup written to $BackupFile"

  # Prune backups older than KeepDays
  $cutoff = (Get-Date).AddDays(-$KeepDays)
  Get-ChildItem -Path $OutDir -Filter "${DbName}_*.sql" |
    Where-Object { $_.LastWriteTime -lt $cutoff } |
    Remove-Item -Force
} finally {
  Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}
