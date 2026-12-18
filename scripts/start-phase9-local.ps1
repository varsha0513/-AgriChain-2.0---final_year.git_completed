[CmdletBinding()]
param(
  [int]$BackendPort = 5000,
  [int]$IpfsGatewayPort = 8082,
  [switch]$SkipIpfs
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

Write-Output 'AgriChain Phase 9 local startup'

if (-not $SkipIpfs) {
  Write-Output 'Starting or checking native Kubo IPFS...'
  & (Join-Path $PSScriptRoot 'start-native-ipfs.ps1') -GatewayPort $IpfsGatewayPort
} else {
  Write-Output 'Skipping IPFS startup by request.'
}

Write-Output 'Starting or checking the backend...'
& (Join-Path $PSScriptRoot 'start-backend-safe.ps1') -Port $BackendPort

try {
  $rpc = Invoke-WebRequest -Uri 'http://127.0.0.1:8545' -Method Post -ContentType 'application/json' -Body '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' -UseBasicParsing -TimeoutSec 5
  $chain = ($rpc.Content | ConvertFrom-Json).result
  Write-Output "Hardhat chain reachable (chainId $chain)."
} catch {
  Write-Output 'WARNING: Hardhat node is not reachable at http://127.0.0.1:8545. Start it with: npm run node'
}

Write-Output ''
Write-Output 'Phase 9 services:'
Write-Output "  Backend:      http://127.0.0.1:$BackendPort"
Write-Output "  IPFS gateway: http://127.0.0.1:$IpfsGatewayPort"
Write-Output '  Frontend:     run "npm start" in the frontend folder (http://127.0.0.1:3000)'
Write-Output ''
Write-Output 'Run runtime verification with: npm run verify:phase9'
