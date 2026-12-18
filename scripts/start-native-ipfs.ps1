[CmdletBinding()]
param(
  [int]$ApiPort = 5001,
  [int]$GatewayPort = 8082,
  [int]$TimeoutSec = 60,
  [switch]$Online,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path -Parent $PSScriptRoot
$InstallDir = Join-Path $Root 'tools\kubo'
$RepoPath = Join-Path $Root '.ipfs'
$KuboExe = Join-Path $InstallDir 'ipfs.exe'
$LogDir = Join-Path $Root 'backend\logs'
$LogPath = Join-Path $LogDir 'ipfs-phase9.log'
$ApiUrl = "http://127.0.0.1:$ApiPort/api/v0/version"

function Test-Tcp {
  param([int]$Port)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $Port)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Test-IpfsApi {
  $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
  if ($curl) {
    try {
      $raw = & curl.exe -s -m 5 -X POST -H 'User-Agent: agrichain-healthcheck' $ApiUrl 2>$null
      if (-not $raw) { return $false }
      $parsed = $raw | ConvertFrom-Json
      return [bool]$parsed.Version
    } catch {
      return $false
    }
  }
  try {
    $response = Invoke-RestMethod -Uri $ApiUrl -Method Post -Headers @{ 'User-Agent' = 'agrichain-healthcheck' } -TimeoutSec 5
    return [bool]$response.Version
  } catch {
    return $false
  }
}

function Get-IpfsVersion {
  $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
  if ($curl) {
    $raw = & curl.exe -s -m 5 -X POST -H 'User-Agent: agrichain-healthcheck' $ApiUrl 2>$null
    if ($raw) { return ($raw | ConvertFrom-Json).Version }
  }
  return (Invoke-RestMethod -Uri $ApiUrl -Method Post -Headers @{ 'User-Agent' = 'agrichain-healthcheck' } -TimeoutSec 5).Version
}

if (-not (Test-Path -LiteralPath $KuboExe)) {
  if ($SkipInstall) { throw "Kubo is not installed at $KuboExe. Run scripts/install-kubo.ps1 first." }
  Write-Output "Kubo is not installed. Running bounded install..."
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'install-kubo.ps1') -ApiPort $ApiPort -GatewayPort $GatewayPort
  if ($LASTEXITCODE -ne 0) { throw 'Kubo installation failed.' }
}

if (Test-IpfsApi) {
  $version = (Get-IpfsVersion)
  Write-Output "IPFS daemon already healthy on 127.0.0.1:$ApiPort (Kubo $version)"
  exit 0
}

if (Test-Tcp -Port $ApiPort) {
  throw "Port $ApiPort is in use, but the IPFS RPC API is not healthy. Inspect the existing process instead of starting a duplicate."
}

if (Test-Tcp -Port $GatewayPort) {
  $owner = Get-NetTCPConnection -LocalPort $GatewayPort -State Listen -ErrorAction SilentlyContinue |
    Select-Object -First 1
  $procName = if ($owner) { (Get-Process -Id $owner.OwningProcess -ErrorAction SilentlyContinue).ProcessName } else { 'unknown' }
  throw "Port $GatewayPort is already in use by '$procName'. Choose another -GatewayPort (for example 8083) or stop the unrelated process."
}

if (-not (Test-Path -LiteralPath (Join-Path $RepoPath 'config'))) {
  throw "IPFS repository is missing at $RepoPath. Run scripts/install-kubo.ps1 first."
}

New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
if (Test-Path -LiteralPath $LogPath) {
  Move-Item -LiteralPath $LogPath -Destination "$LogPath.previous" -Force -ErrorAction SilentlyContinue
}

$daemonArgs = if ($Online) { 'daemon' } else { 'daemon --offline' }
$escapedRepo = $RepoPath.Replace("'", "''")
$escapedExe = $KuboExe.Replace("'", "''")
$escapedLog = $LogPath.Replace("'", "''")
$inner = "`$env:IPFS_PATH = '$escapedRepo'; & '$escapedExe' $daemonArgs *> '$escapedLog'"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$commandLine = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encoded"
$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = $commandLine
  CurrentDirectory = $Root
}
if ($result.ReturnValue -ne 0) {
  throw "Could not start the IPFS daemon (Win32_Process return code $($result.ReturnValue))"
}

$deadline = (Get-Date).AddSeconds($TimeoutSec)
do {
  if (Test-IpfsApi) {
    $version = (Get-IpfsVersion)
    Write-Output "IPFS daemon ready on 127.0.0.1:$ApiPort (Kubo $version, PID $($result.ProcessId))"
    Write-Output "Gateway: http://127.0.0.1:$GatewayPort"
    Write-Output "Repository: $RepoPath"
    Write-Output "Log: $LogPath"
    exit 0
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

if (Test-Path -LiteralPath $LogPath) {
  Get-Content -LiteralPath $LogPath -Tail 40
}
throw "IPFS daemon did not become healthy at $ApiUrl. See $LogPath"
