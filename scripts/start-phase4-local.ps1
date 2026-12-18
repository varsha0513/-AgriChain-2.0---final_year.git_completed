param(
  [switch]$Redeploy,
  [switch]$Seed,
  [switch]$Restart,
  [switch]$SkipBackend,
  [switch]$SkipFrontend
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$MongoContainer = 'agrichain-phase4-mongo'
$MongoVolume = 'agrichain-phase4-runtime-data'
$MongoPort = 27018
$MongoUri = "mongodb://127.0.0.1:$MongoPort/supply-chain-phase4-runtime"
$RpcUrl = 'http://127.0.0.1:8545'
$BackendUrl = 'http://127.0.0.1:5000/api/health'
$FrontendUrl = 'http://127.0.0.1:3000'
$HardhatLog = Join-Path $Root 'hardhat-phase4.out.log'
$BackendLog = Join-Path $Root 'backend-phase4.out.log'
$FrontendLog = Join-Path $Root 'frontend-phase4.out.log'

function Test-Http {
  param([string]$Url)
  try {
    $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
  } catch {
    return $false
  }
}

function Wait-Http {
  param([string]$Url, [string]$Name, [int]$TimeoutSec = 120)
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    if (Test-Http -Url $Url) {
      Write-Output "$Name ready: $Url"
      return
    }
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)
  throw "$Name did not become ready: $Url"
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
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)
  throw "Hardhat RPC did not become ready: $RpcUrl"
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

function Wait-Tcp {
  param([int]$Port, [string]$Name, [int]$TimeoutSec = 120)
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    if (Test-Tcp -Port $Port) {
      Write-Output "$Name ready on port $Port"
      return
    }
    Start-Sleep -Seconds 2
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
  $paths = @(
    (Join-Path $Root 'blockchain\deployment.json'),
    (Join-Path $Root 'blockchain\escrow-deployment.json'),
    (Join-Path $Root 'blockchain\crop-sale-settlement-deployment.json')
  )
  foreach ($path in $paths) {
    if (-not (Test-Path -LiteralPath $path)) { return $false }
  }

  $supplyChain = Get-Content -LiteralPath $paths[0] -Raw | ConvertFrom-Json
  $escrow = Get-Content -LiteralPath $paths[1] -Raw | ConvertFrom-Json
  $settlement = Get-Content -LiteralPath $paths[2] -Raw | ConvertFrom-Json

  if ($settlement.supplyChainAddress -ne $supplyChain.address) { return $false }

  foreach ($address in @($supplyChain.address, $escrow.address, $settlement.address)) {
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

function Invoke-Docker {
  param([string[]]$Arguments)
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $output = & docker @Arguments 2>$null
    return [pscustomobject]@{
      ExitCode = $LASTEXITCODE
      Output = $output
    }
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw 'Docker CLI is required for the isolated MongoDB runtime.'
}

$dockerInfo = Invoke-Docker -Arguments @('info')
if ($dockerInfo.ExitCode -ne 0) {
  $dockerDesktop = 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
  if (-not (Test-Path -LiteralPath $dockerDesktop)) {
    throw 'Docker Desktop is not running and could not be found.'
  }
  Start-Process -FilePath $dockerDesktop | Out-Null
  $deadline = (Get-Date).AddSeconds(180)
  do {
    Start-Sleep -Seconds 5
    $dockerInfo = Invoke-Docker -Arguments @('info')
  } while ($dockerInfo.ExitCode -ne 0 -and (Get-Date) -lt $deadline)
  if ($dockerInfo.ExitCode -ne 0) {
    throw 'Docker Desktop did not become ready.'
  }
}

$containerExists = (Invoke-Docker -Arguments @('ps', '-a', '--filter', "name=^/$MongoContainer$", '--format', '{{.Names}}')).Output
if (-not $containerExists) {
  $run = Invoke-Docker -Arguments @('run', '-d', '--name', $MongoContainer, '-p', "${MongoPort}:27017", '-v', "${MongoVolume}:/data/db", 'mongo:7')
  if ($run.ExitCode -ne 0) {
    throw 'Failed to create the isolated MongoDB container.'
  }
  Write-Output "Created MongoDB container $MongoContainer"
} else {
  $containerRunning = (Invoke-Docker -Arguments @('ps', '--filter', "name=^/$MongoContainer$", '--format', '{{.Names}}')).Output
  if (-not $containerRunning) {
    $start = Invoke-Docker -Arguments @('start', $MongoContainer)
    if ($start.ExitCode -ne 0) {
      throw "Failed to start MongoDB container $MongoContainer."
    }
    Write-Output "Started MongoDB container $MongoContainer"
  }
}
Wait-Tcp -Port $MongoPort -Name 'MongoDB' -TimeoutSec 120

if (-not (Test-Rpc)) {
  $hardhatCommand = '/c npx hardhat node > "' + $HardhatLog + '" 2>&1'
  Start-Process -FilePath 'cmd.exe' -ArgumentList $hardhatCommand -WorkingDirectory (Join-Path $Root 'blockchain') -WindowStyle Hidden | Out-Null
  Wait-Rpc -TimeoutSec 120
} else {
  Write-Output "Hardhat already running: $RpcUrl"
}

if ($Redeploy -or -not (Test-Deployments)) {
  Push-Location (Join-Path $Root 'blockchain')
  try {
    npx hardhat run scripts/deploy.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'SupplyChain deployment failed' }
    npx hardhat run scripts/deployEscrow.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'MarketplaceEscrow deployment failed' }
    npx hardhat run scripts/deployCropSaleSettlement.js --network localhost
    if ($LASTEXITCODE -ne 0) { throw 'CropSaleSettlement deployment failed' }
  } finally {
    Pop-Location
  }
} else {
  Write-Output 'Existing Phase 4 deployments are present and have bytecode on-chain.'
}

if ($Seed) {
  Push-Location (Join-Path $Root 'backend')
  try {
    'set "MONGODB_URI=' + $MongoUri + '" && node scripts/seedUsers.js' | cmd.exe /c
    if ($LASTEXITCODE -ne 0) { throw 'Demo user seeding failed' }
    if ($env:ADMIN_EMAIL -and $env:ADMIN_PASSWORD -and $env:ADMIN_WALLET) {
      'set "MONGODB_URI=' + $MongoUri + '" && node scripts/createAdmin.js' | cmd.exe /c
      if ($LASTEXITCODE -ne 0) { throw 'Admin seeding failed' }
    } else {
      Write-Output 'Skipped admin seeding: set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_WALLET to create the local admin.'
    }
  } finally {
    Pop-Location
  }
}

if ($Restart) {
  Stop-Port -Port 5000
  Stop-Port -Port 3000
  Start-Sleep -Seconds 2
}

if (-not $SkipBackend) {
  if (Test-Http -Url $BackendUrl) {
    Write-Output "Backend already running: $BackendUrl"
  } else {
    $backendCommand = '/c set "MONGODB_URI=' + $MongoUri + '" && node server.js > "' + $BackendLog + '" 2>&1'
    Start-Process -FilePath 'cmd.exe' -ArgumentList $backendCommand -WorkingDirectory (Join-Path $Root 'backend') -WindowStyle Hidden | Out-Null
    Wait-Http -Url $BackendUrl -Name 'Backend' -TimeoutSec 120
  }
}

if (-not $SkipFrontend) {
  if (Test-Http -Url $FrontendUrl) {
    Write-Output "Frontend already running: $FrontendUrl"
  } else {
    $frontendCommand = '/c set "BROWSER=none" && set "PORT=3000" && npm start > "' + $FrontendLog + '" 2>&1'
    Start-Process -FilePath 'cmd.exe' -ArgumentList $frontendCommand -WorkingDirectory (Join-Path $Root 'frontend') -WindowStyle Hidden | Out-Null
    Wait-Http -Url $FrontendUrl -Name 'Frontend' -TimeoutSec 180
  }
}

$supplyChain = Get-Content -LiteralPath (Join-Path $Root 'blockchain\deployment.json') -Raw | ConvertFrom-Json
$settlement = Get-Content -LiteralPath (Join-Path $Root 'blockchain\crop-sale-settlement-deployment.json') -Raw | ConvertFrom-Json

Write-Output ''
Write-Output 'Phase 4 local stack'
Write-Output "MongoDB: $MongoUri"
Write-Output "RPC: $RpcUrl"
Write-Output "SupplyChain: $($supplyChain.address)"
Write-Output "CropSaleSettlement: $($settlement.address)"
Write-Output "Backend: http://127.0.0.1:5000"
Write-Output "Frontend: http://127.0.0.1:3000"
