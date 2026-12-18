[CmdletBinding()]
param(
  [switch]$Redeploy,
  [switch]$Seed,
  [switch]$Restart,
  [switch]$SkipBackend,
  [switch]$SkipFrontend
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$MongoPort = 27017
$MongoDb = 'supply-chain'
$MongoUri = "mongodb://127.0.0.1:$MongoPort/$MongoDb"
$RpcUrl = 'http://127.0.0.1:8545'
$BackendHealth = 'http://127.0.0.1:5000/api/health'
$FrontendUrl = 'http://127.0.0.1:3000'
$HardhatLog = Join-Path $Root 'hardhat-phase5.out.log'
$BackendLog = Join-Path $Root 'backend-phase5.out.log'
$FrontendLog = Join-Path $Root 'frontend-phase5.out.log'
$DeploymentPaths = @(
  (Join-Path $Root 'blockchain\deployment.json'),
  (Join-Path $Root 'blockchain\escrow-deployment.json'),
  (Join-Path $Root 'blockchain\crop-sale-settlement-deployment.json'),
  (Join-Path $Root 'blockchain\microloan-deployment.json')
)
$HardhatBin = Join-Path $Root 'node_modules\.bin\hardhat.cmd'
if (-not (Test-Path -LiteralPath $HardhatBin)) {
  $HardhatBin = 'npx.cmd'
}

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

function Test-Http {
  param([string]$Url)
  try {
    $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

function Test-Rpc {
  try {
    $body = @{ jsonrpc = '2.0'; method = 'eth_chainId'; params = @(); id = 1 } | ConvertTo-Json
    $response = Invoke-RestMethod -Uri $RpcUrl -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 5
    return $response.result -eq '0x7a69'
  } catch {
    return $false
  }
}

function Wait-Rpc {
  param([int]$TimeoutSec = 120)
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    if (Test-Rpc) {
      Write-Output "Hardhat ready: $RpcUrl"
      return
    }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $deadline)
  throw "Hardhat RPC did not become ready: $RpcUrl"
}

function Wait-Http {
  param([string]$Url, [string]$Name, [int]$TimeoutSec = 120)
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    if (Test-Http -Url $Url) {
      Write-Output "$Name ready: $Url"
      return
    }
    Start-Sleep -Seconds 1
  } while ((Get-Date) -lt $deadline)
  throw "$Name did not become ready: $Url"
}

function Wait-Tcp {
  param([int]$Port, [string]$Name, [int]$TimeoutSec = 120)
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    if (Test-Tcp -Port $Port) {
      Write-Output "$Name ready on port $Port"
      return
    }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $deadline)
  throw "$Name did not open port $Port"
}

function Get-ContractCode {
  param([string]$Address)
  if (-not $Address) { return '0x' }
  $body = @{ jsonrpc = '2.0'; method = 'eth_getCode'; params = @($Address, 'latest'); id = 1 } | ConvertTo-Json
  $response = Invoke-RestMethod -Uri $RpcUrl -Method Post -Body $body -ContentType 'application/json' -TimeoutSec 10
  return $response.result
}

function Test-Deployments {
  foreach ($path in $DeploymentPaths) {
    if (-not (Test-Path -LiteralPath $path)) { return $false }
  }

  $supplyChain = Get-Content -LiteralPath $DeploymentPaths[0] -Raw | ConvertFrom-Json
  $escrow = Get-Content -LiteralPath $DeploymentPaths[1] -Raw | ConvertFrom-Json
  $settlement = Get-Content -LiteralPath $DeploymentPaths[2] -Raw | ConvertFrom-Json
  $microloan = Get-Content -LiteralPath $DeploymentPaths[3] -Raw | ConvertFrom-Json

  if ($supplyChain.chainId -ne '31337' -or $escrow.chainId -ne '31337') { return $false }
  if ($settlement.chainId -ne '31337' -or $microloan.chainId -ne '31337') { return $false }
  if ($settlement.supplyChainAddress -ne $supplyChain.address) { return $false }
  if ($settlement.microloanAddress -ne $microloan.address) { return $false }
  if ($microloan.authorizedSettlement -ne $settlement.address) { return $false }

  foreach ($address in @($supplyChain.address, $escrow.address, $settlement.address, $microloan.address)) {
    $code = Get-ContractCode -Address $address
    if (-not $code -or $code -eq '0x') { return $false }
  }

  return $true
}

function Stop-Port {
  param([int]$Port)
  $processIds = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($processId in $processIds) {
    if ($processId) {
      Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
    }
  }
}

function Show-LogTail {
  param([string]$Path, [int]$Lines = 30)
  if (Test-Path -LiteralPath $Path) {
    Write-Output "Last $Lines lines of $Path"
    Get-Content -LiteralPath $Path -Tail $Lines
  }
}

function Start-BackgroundCommand {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string[]]$Arguments = @(),
    [Parameter(Mandatory = $true)][string]$WorkingDirectory,
    [Parameter(Mandatory = $true)][string]$LogPath,
    [hashtable]$Environment = @{}
  )

  $escapedWork = $WorkingDirectory.Replace("'", "''")
  $escapedLog = $LogPath.Replace("'", "''")
  $escapedFile = $FilePath.Replace("'", "''")
  $environmentLines = @()
  foreach ($key in $Environment.Keys) {
    $value = ([string]$Environment[$key]).Replace("'", "''")
    $environmentLines += "`$env:$key = '$value'"
  }
  $argumentLine = ($Arguments | ForEach-Object {
    $argument = [string]$_
    if ($argument -match '\s') {
      "'" + $argument.Replace("'", "''") + "'"
    } else {
      $argument
    }
  }) -join ' '

  $inner = @(
    "`$ErrorActionPreference = 'Continue'"
    ($environmentLines -join '; ')
    "Set-Location -LiteralPath '$escapedWork'"
    "& '$escapedFile' $argumentLine *> '$escapedLog'"
  ) -join '; '

  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
  $commandLine = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encoded"
  $result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = $commandLine
    CurrentDirectory = $WorkingDirectory
  }
  if ($result.ReturnValue -ne 0) {
    throw "Could not start $FilePath (Win32_Process return code $($result.ReturnValue))"
  }
  Write-Output "Started $FilePath in the background (PID $($result.ProcessId))"
}

if ($Restart) {
  Stop-Port -Port 5000
  Stop-Port -Port 3000
  Start-Sleep -Seconds 2
}

& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'start-native-mongodb.ps1') -Port $MongoPort
if ($LASTEXITCODE -ne 0) { throw 'Native MongoDB startup failed' }
Wait-Tcp -Port $MongoPort -Name 'MongoDB'

if (-not (Test-Rpc)) {
  Start-BackgroundCommand -FilePath $HardhatBin -Arguments @('node') -WorkingDirectory (Join-Path $Root 'blockchain') -LogPath $HardhatLog
  try {
    Wait-Rpc -TimeoutSec 120
  } catch {
    Show-LogTail -Path $HardhatLog
    throw
  }
} else {
  Write-Output "Hardhat already running: $RpcUrl"
}

$deploymentChanged = $false
if ($Redeploy -or -not (Test-Deployments)) {
  Push-Location (Join-Path $Root 'blockchain')
  try {
    & $HardhatBin run scripts/deploy.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'SupplyChain deployment failed' }
    & $HardhatBin run scripts/deployEscrow.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'MarketplaceEscrow deployment failed' }
    & $HardhatBin run scripts/deployPhase6.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'Phase 6 Microloan/CropSaleSettlement deployment failed' }
  } finally {
    Pop-Location
  }
  $deploymentChanged = $true
  Write-Output 'All four contracts and Phase 6 cross-contract links were deployed; local environment files were updated.'
} else {
  Write-Output 'Existing Phase 5/6 deployments are present, cross-linked, and have bytecode on-chain.'
}

if ($deploymentChanged -and -not $SkipBackend) {
  Stop-Port -Port 5000
  Start-Sleep -Seconds 1
}
if ($deploymentChanged -and -not $SkipFrontend) {
  Stop-Port -Port 3000
  Start-Sleep -Seconds 1
}

if ($Seed) {
  Push-Location (Join-Path $Root 'backend')
  try {
    $previousMongoUri = $env:MONGODB_URI
    $env:MONGODB_URI = $MongoUri
    & node scripts/seedUsers.js
    if ($LASTEXITCODE -ne 0) { throw 'Demo user seeding failed' }
    if ($env:ADMIN_EMAIL -and $env:ADMIN_PASSWORD -and $env:ADMIN_WALLET) {
      & node scripts/createAdmin.js
      if ($LASTEXITCODE -ne 0) { throw 'Admin seeding failed' }
    } else {
      Write-Output 'Skipped admin seeding: set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_WALLET to create a local admin.'
    }
    $env:MONGODB_URI = $previousMongoUri
  } finally {
    Pop-Location
  }
}

if (-not $SkipBackend) {
  if (Test-Http -Url $BackendHealth) {
    Write-Output "Backend already running: $BackendHealth"
  } else {
    Start-BackgroundCommand -FilePath 'node.exe' -Arguments @('server.js') -WorkingDirectory (Join-Path $Root 'backend') -LogPath $BackendLog
    try {
      Wait-Http -Url $BackendHealth -Name 'Backend' -TimeoutSec 120
    } catch {
      Show-LogTail -Path $BackendLog
      throw
    }
  }
}

if (-not $SkipFrontend) {
  if (Test-Http -Url $FrontendUrl) {
    Write-Output "Frontend already running: $FrontendUrl"
  } else {
    Start-BackgroundCommand -FilePath 'cmd.exe' -Arguments @('/d', '/c', 'npm start') -WorkingDirectory (Join-Path $Root 'frontend') -LogPath $FrontendLog -Environment @{ BROWSER = 'none'; PORT = '3000' }
    try {
      Wait-Http -Url $FrontendUrl -Name 'Frontend' -TimeoutSec 180
    } catch {
      Show-LogTail -Path $FrontendLog
      throw
    }
  }
}

$supplyChain = Get-Content -LiteralPath $DeploymentPaths[0] -Raw | ConvertFrom-Json
$escrow = Get-Content -LiteralPath $DeploymentPaths[1] -Raw | ConvertFrom-Json
$settlement = Get-Content -LiteralPath $DeploymentPaths[2] -Raw | ConvertFrom-Json
$microloan = Get-Content -LiteralPath $DeploymentPaths[3] -Raw | ConvertFrom-Json

Write-Output ''
Write-Output 'Phase 5 local stack'
Write-Output "MongoDB: $MongoUri"
Write-Output "RPC: $RpcUrl"
Write-Output "SupplyChain: $($supplyChain.address)"
Write-Output "MarketplaceEscrow: $($escrow.address)"
Write-Output "CropSaleSettlement: $($settlement.address)"
Write-Output "Microloan: $($microloan.address)"
Write-Output "Backend health: $BackendHealth"
Write-Output "Frontend: $FrontendUrl"
