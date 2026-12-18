param(
  [int]$Port = 27017,
  [string]$DbPath,
  [string]$LogPath
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
if (-not $DbPath) {
  $DbPath = Join-Path $Root 'backend\.data\mongodb-phase5'
}
if (-not $LogPath) {
  $LogPath = Join-Path $Root 'mongodb-phase5.log'
}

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

if (Test-Tcp -TargetPort $Port) {
  Write-Output "MongoDB already listening on 127.0.0.1:$Port"
  exit 0
}

$candidates = @()
if ($env:MONGOD_BIN) {
  $candidates += $env:MONGOD_BIN
}
$candidates += @(
  (Join-Path $env:USERPROFILE '.cache\mongodb-binaries\mongod-x64-win32-7.0.24.exe')
)
$cacheRoot = Join-Path $env:USERPROFILE '.cache\mongodb-binaries'
if (Test-Path -LiteralPath $cacheRoot) {
  $candidates += Get-ChildItem -LiteralPath $cacheRoot -Filter 'mongod*.exe' -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -ExpandProperty FullName
}
$mongoCommands = @('mongod')
foreach ($commandName in $mongoCommands) {
  $command = Get-Command $commandName -ErrorAction SilentlyContinue
  if ($command) {
    $candidates += $command.Source
  }
}
$mongoBin = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $mongoBin) {
  throw 'Native mongod.exe was not found. Install MongoDB Community Server or set MONGOD_BIN. Docker is not used by Phase 5.'
}

New-Item -ItemType Directory -Path $DbPath -Force | Out-Null

$arguments = @(
  '--dbpath', "`"$DbPath`"",
  '--bind_ip', '127.0.0.1',
  '--port', $Port.ToString(),
  '--logpath', "`"$LogPath`"",
  '--logappend'
)

$escapedBin = $mongoBin.Replace("'", "''")
$escapedDbPath = $DbPath.Replace("'", "''")
$escapedLogPath = $LogPath.Replace("'", "''")
$inner = "& '$escapedBin' --dbpath '$escapedDbPath' --bind_ip 127.0.0.1 --port $Port --logpath '$escapedLogPath' --logappend"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
$commandLine = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encoded"
$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine = $commandLine
  CurrentDirectory = $Root
}
if ($result.ReturnValue -ne 0) {
  throw "Could not start mongod (Win32_Process return code $($result.ReturnValue))"
}

$deadline = (Get-Date).AddSeconds(60)
do {
  if (Test-Tcp -TargetPort $Port) {
    Write-Output "Native MongoDB ready on 127.0.0.1:$Port (PID $($result.ProcessId))"
    Write-Output "Data directory: $DbPath"
    exit 0
  }
  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

throw "Native MongoDB did not open port $Port. See $LogPath"
