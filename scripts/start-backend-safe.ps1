param(
  [int]$Port = 5000,
  [int]$TimeoutSec = 60
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $Root 'backend'
$LogPath = Join-Path $Root 'backend-phase7.out.log'
$HealthUrl = "http://127.0.0.1:$Port/api/health"

function Test-Tcp {
  param([int]$TargetPort)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $TargetPort)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Test-Health {
  try {
    $response = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 5
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

if (Test-Tcp -TargetPort $Port) {
  if (Test-Health) {
    Write-Output "Backend already healthy on port $Port"
    exit 0
  }
  throw "Port $Port is in use, but $HealthUrl is not healthy. Inspect the existing process instead of starting a duplicate."
}

$escapedWork = $BackendDir.Replace("'", "''")
$escapedFile = 'node.exe'.Replace("'", "''")
$escapedLog = $LogPath.Replace("'", "''")
$inner = "`$ErrorActionPreference = 'Continue'; Set-Location -LiteralPath '$escapedWork'; & '$escapedFile' server.js *> '$escapedLog'"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$commandLine = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encoded"
$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = $commandLine
  CurrentDirectory = $BackendDir
}
if ($result.ReturnValue -ne 0) {
  throw "Could not start the backend (Win32_Process return code $($result.ReturnValue))"
}

$deadline = (Get-Date).AddSeconds($TimeoutSec)
do {
  if (Test-Health) {
    Write-Output "Backend ready on $HealthUrl (PID $($result.ProcessId))"
    Write-Output "Log: $LogPath"
    exit 0
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

if (Test-Path -LiteralPath $LogPath) {
  Get-Content -LiteralPath $LogPath -Tail 30
}
throw "Backend did not become healthy at $HealthUrl. See $LogPath"
