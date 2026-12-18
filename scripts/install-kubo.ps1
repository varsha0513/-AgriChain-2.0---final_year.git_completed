[CmdletBinding()]
param(
  [string]$Version = 'v0.43.2',
  [string]$InstallDir,
  [string]$RepoPath,
  [int]$ApiPort = 5001,
  [int]$GatewayPort = 8082,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = Split-Path -Parent $PSScriptRoot
if (-not $InstallDir) { $InstallDir = Join-Path $Root 'tools\kubo' }
if (-not $RepoPath) { $RepoPath = Join-Path $Root '.ipfs' }
$KuboExe = Join-Path $InstallDir 'ipfs.exe'

function Test-KuboVersion {
  param([string]$Exe, [string]$Expected)
  if (-not (Test-Path -LiteralPath $Exe)) { return $false }
  try {
    $raw = & $Exe --version 2>&1 | Out-String
    return $raw -match [regex]::Escape($Expected.TrimStart('v'))
  } catch {
    return $false
  }
}

function Get-Sha512Hex {
  param([string]$Path)
  $sha = [System.Security.Cryptography.SHA512]::Create()
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    $hash = $sha.ComputeHash($stream)
  } finally {
    $stream.Dispose()
    $sha.Dispose()
  }
  return (($hash | ForEach-Object { $_.ToString('x2') }) -join '')
}

if (-not $Force -and (Test-KuboVersion -Exe $KuboExe -Expected $Version)) {
  Write-Output "Kubo $Version already installed at $KuboExe"
} else {
  $asset = "kubo_${Version}_windows-amd64.zip"
  $base = "https://github.com/ipfs/kubo/releases/download/$Version"
  $tmp = Join-Path $env:TEMP "agrichain-kubo-$Version"
  New-Item -ItemType Directory -Path $tmp -Force | Out-Null
  $zipPath = Join-Path $tmp $asset
  $shaPath = Join-Path $tmp "$asset.sha512"

  Write-Output "Downloading $asset metadata from GitHub releases (dist.ipfs.tech was unreachable)..."
  Invoke-WebRequest -Uri "$base/$asset.sha512" -OutFile $shaPath -UseBasicParsing -TimeoutSec 120
  $expected = ((Get-Content -LiteralPath $shaPath -Raw) -split '\s+')[0].Trim().ToLowerInvariant()
  $actual = if (Test-Path -LiteralPath $zipPath) { (Get-Sha512Hex -Path $zipPath).ToLowerInvariant() } else { '' }
  if ($actual -ne $expected) {
    Write-Output "Downloading $asset from GitHub releases..."
    Invoke-WebRequest -Uri "$base/$asset" -OutFile $zipPath -UseBasicParsing -TimeoutSec 300
    $actual = (Get-Sha512Hex -Path $zipPath).ToLowerInvariant()
  } else {
    Write-Output "Using previously downloaded archive with a matching checksum."
  }
  if (-not $expected -or $expected -ne $actual) {
    Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue
    throw "Kubo archive checksum verification failed. Expected $expected but got $actual."
  }
  Write-Output "Checksum verified (SHA-512)."

  $extract = Join-Path $tmp 'extract'
  if (Test-Path -LiteralPath $extract) { Remove-Item -LiteralPath $extract -Recurse -Force }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipPath, $extract)

  $innerDir = Get-ChildItem -LiteralPath $extract -Directory | Select-Object -First 1
  if (-not $innerDir) { throw 'Kubo archive did not contain an installation directory.' }
  $sourceExe = Join-Path $innerDir.FullName 'ipfs.exe'
  if (-not (Test-Path -LiteralPath $sourceExe)) { throw 'Kubo archive did not contain ipfs.exe.' }

  New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
  Copy-Item -LiteralPath $sourceExe -Destination $KuboExe -Force
  foreach ($extra in @('LICENSE', 'README.md')) {
    $src = Join-Path $innerDir.FullName $extra
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination (Join-Path $InstallDir $extra) -Force }
  }

  if (-not (Test-KuboVersion -Exe $KuboExe -Expected $Version)) {
    throw "Kubo was copied to $KuboExe but its version could not be confirmed."
  }
  Write-Output "Kubo $Version installed at $KuboExe"
}

$env:IPFS_PATH = $RepoPath
$configPath = Join-Path $RepoPath 'config'
if (-not (Test-Path -LiteralPath $configPath)) {
  New-Item -ItemType Directory -Path $RepoPath -Force | Out-Null
  Write-Output "Initializing project-local IPFS repository at $RepoPath"
  & $KuboExe init 2>&1 | Out-String | Write-Output
  if ($LASTEXITCODE -ne 0) { throw "ipfs init failed with exit code $LASTEXITCODE" }

  & $KuboExe config Addresses.API "/ip4/127.0.0.1/tcp/$ApiPort" | Out-Null
  & $KuboExe config Addresses.Gateway "/ip4/127.0.0.1/tcp/$GatewayPort" | Out-Null
  & $KuboExe config --json Discovery.MDNS.Enabled false | Out-Null
  Write-Output "Configured API 127.0.0.1:$ApiPort and gateway 127.0.0.1:$GatewayPort"
} else {
  $currentApi = (& $KuboExe config Addresses.API 2>&1 | Out-String).Trim()
  $currentGateway = (& $KuboExe config Addresses.Gateway 2>&1 | Out-String).Trim()
  Write-Output "Existing IPFS repository preserved at $RepoPath (not reinitialized)."
  Write-Output "Repository API: $currentApi"
  Write-Output "Repository gateway: $currentGateway"
  if ($currentApi -notmatch "tcp/$ApiPort`$") {
    Write-Output "WARNING: repository API address differs from requested port $ApiPort; leaving existing configuration unchanged."
  }
  if ($currentGateway -notmatch "tcp/$GatewayPort`$") {
    Write-Output "WARNING: repository gateway address differs from requested port $GatewayPort; leaving existing configuration unchanged."
  }
}

Write-Output "Installation directory: $InstallDir"
Write-Output "Repository directory: $RepoPath"
