# âš¡ Quick Start Cheat Sheet

> **Verified status (2026-12-11):** local Hardhat only. Phases 5-9 are deployed and runtime-verified locally with 103/103 contract tests, 76/76 backend unit tests, 33/33 backend integration tests, 45/45 Phase 8, 52/52 Phase 7, 40/40 Phase 6, 133/133 Phase 5, and 15/15 consolidated Phase 9 checks. Phase 9 adds consent-gated GPS tracking, native local Kubo IPFS, a digest-only EvidenceRegistry, and deterministic English/Tamil voice search. No Sepolia deployment, hosted IPFS/Pinata, or production deployment. Frontend production build passes with 13 hook-dependency warnings. See [`audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md`](audit/PHASE_9_ADVANCED_INTEGRATION_REPORT.md).
>
> **Phase 5/6/7/8 local stack:** run `npm run start:phase5` to start native MongoDB, Hardhat, all five deployments, backend, and frontend. The script returns after bounded health checks; services run in hidden background processes. Then run `node scripts/verify-phase6-runtime.js`, `node scripts/verify-phase7-runtime.js`, and `node scripts/verify-phase8-runtime.js` for repayment, passport, and sustainability evidence.

## ðŸš€ Installation (5 Minutes)

```bash
# 1. Install all dependencies
npm run install-all

# 2. Configure environment variables
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp blockchain/.env.example blockchain/.env

# Edit .env files with your:
# - MongoDB URI (local or Atlas)
# - Local RPC URL (http://127.0.0.1:8545)
# - Private key only if you want on-chain writes
# - Native local Kubo IPFS is used (not Pinata)
```

## ðŸ”— Deploy Smart Contract (2 Minutes)

### Option A: Local Development
```bash
# Terminal 1: Start local blockchain
cd blockchain
npx hardhat node

# Terminal 2: Deploy
npx hardhat run scripts/deploy.js --network localhost
npx hardhat run scripts/deployEscrow.js --network localhost
npx hardhat run scripts/deployPhase6.js --network localhost
npx hardhat run scripts/deployEvidenceRegistry.js --network localhost
```

### Option B: Sepolia Testnet â€” Not Performed
```bash
# Optional future work; requires funded key + working RPC.
cd blockchain
npx hardhat run scripts/deploy.js --network sepolia
```

## â–¶ï¸ Start Application (30 Seconds)

```bash
# Terminal 1: Backend (port 5000)
cd backend
npm run dev

# Terminal 2: Frontend (port 3000)
cd frontend
npm start
```

## ðŸ§ª Quick Test

```bash
# Verify blockchain integration
node scripts/verify-blockchain-integration.js

# Expected: 100% pass rate âœ…
```

## ðŸ“‹ Create Your First Batch

### 1. Register as Farmer
- Go to: http://localhost:3000/register
- Fill details:
  - Name: `Test Farmer`
  - Email: `farmer@test.com`
  - Password: `<local-demo-password>` (use the value from your local seed environment)
  - Role: `Farmer`
  - Wallet: `0x1234...` (any testnet address)

### 2. Login
- Go to: http://localhost:3000/login
- Use credentials above

### 3. Create Batch
- Click "Create New Batch"
- Fill:
  - Product: `Organic Tomatoes`
  - Quantity: `500 kg`
  - Harvest Date: Today
  - Location: Your city
- Click "Create"
- âœ… **See blockchain transaction hash!**

### 4. Verify on Blockchain
- Go to: http://localhost:3000/consumer
- Enter your batch ID
- âœ… **See "Verified on Blockchain" badge!**

## ðŸ” API Endpoints Cheat Sheet

```bash
# Health check
curl http://localhost:5000/api/health

# Get blockchain network info (PUBLIC)
curl http://localhost:5000/api/blockchain/network

# Verify batch on blockchain (PUBLIC)
curl http://localhost:5000/api/blockchain/verify/BATCH-001

# Get transaction details (PUBLIC)
curl http://localhost:5000/api/blockchain/transaction/0xTransactionHash

# Login
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"farmer@test.com","password":"<local-demo-password>"}'

# Create batch (needs token)
curl -X POST http://localhost:5000/api/batch/create \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "batchId":"BATCH-001",
    "productName":"Tomatoes",
    "quantity":"500",
    "unit":"kg"
  }'
```

## ðŸ“± Frontend Routes

- `/login` - Login page
- `/register` - Registration
- `/dashboard` - Role-based dashboard redirect
- `/consumer` - Public batch verification (no login)
- `/batch/:id` - Batch details

## ðŸŽ¨ Use Blockchain Components

```jsx
import BlockchainBadge from './components/BlockchainBadge';
import TransactionHashDisplay from './components/TransactionHashDisplay';
import BlockchainVerification from './components/BlockchainVerification';

// Show verified badge
<BlockchainBadge verified={true} size="md" />

// Show transaction hash with copy & explorer link
<TransactionHashDisplay 
  txHash="0xabc123..." 
  label="Transaction Hash"
/>

// Show full verification panel
<BlockchainVerification batchId="BATCH-001" />
```

## ðŸ› ï¸ Common Commands

```bash
# Compile smart contracts
cd blockchain && npx hardhat compile

# Run contract tests
cd blockchain && npx hardhat test

# Clean and rebuild
cd blockchain && npx hardhat clean && npx hardhat compile

# Check MongoDB connection
node -e "require('./backend/config/db')()"

# Install missing package
cd backend && npm install package-name
cd frontend && npm install package-name

# Check logs
tail -f backend/logs/app.log
```

## ðŸ› Troubleshooting

### "Blockchain service not initialized"
```bash
# Check deployment.json exists
ls backend/deployment.json

# If missing, deploy contract
cd blockchain && npx hardhat run scripts/deploy.js --network localhost
```

### "Transaction failed"
```bash
# Check the local Hardhat node is running on 127.0.0.1:8545
# Use a funded local Hardhat account (no Sepolia faucet)

# Check private key in .env
echo $PRIVATE_KEY
```

### "MongoDB connection failed"
```bash
# Check MONGODB_URI in backend/.env
# Ensure IP is whitelisted in MongoDB Atlas
```

### "Contract not found"
```bash
# Ensure contract is deployed
cat backend/deployment.json

# Check contract address matches in .env
```

## ðŸ“Š Verify Deployment

```bash
# 1. Check all files exist
ls backend/deployment.json
ls frontend/src/contracts/SupplyChain.json
ls blockchain/artifacts/contracts/SupplyChain.sol/SupplyChain.json

# 2. Run verification script
node scripts/verify-blockchain-integration.js

# 3. Check backend health
curl http://localhost:5000/api/health

# 4. Check blockchain network
curl http://localhost:5000/api/blockchain/network

# Expected output:
# {
#   "success": true,
#   "network": {
#     "name": "localhost",
#     "chainId": "31337",
#     "contractAddress": "0x...",
#     "initialized": true
#   }
# }
```

## ðŸŽ¯ Next Steps

1. âœ… Create test users for all roles (Farmer, Distributor, Transport, Retailer)
2. âœ… Create a batch as Farmer
3. âœ… Accept batch as Distributor
4. âœ… Update status as Transport
5. âœ… Verify as Consumer
6. âœ… Check local transactions in the Hardhat console (no Etherscan)

## ðŸ“š Full Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md) - Complete deployment guide
- [TESTING.md](TESTING.md) - Testing instructions
- [BLOCKCHAIN_INTEGRATION_SUMMARY.md](BLOCKCHAIN_INTEGRATION_SUMMARY.md) - Feature summary
- [README.md](README.md) - Project overview

## ðŸ” Environment Variables Quick Reference

### Backend (.env)
```env
PORT=5000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=your_secret_here
BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=your_private_key_without_0x
# Native local Kubo IPFS is used (not Pinata)
PINATA_API_KEY=not_used
PINATA_SECRET_API_KEY=not_used
```

### Frontend (.env)
```env
REACT_APP_API_URL=http://localhost:5000/api
```

### Blockchain (.env)
```env
# Optional; no Sepolia deployment
INFURA_PROJECT_ID=not_used
PRIVATE_KEY=your_private_key_without_0x
ETHERSCAN_API_KEY=not_used
```

## ðŸŽ‰ Success Indicators

âœ… Hardhat node running (Terminal 1)
âœ… Backend server running on :5000 (Terminal 2)
âœ… Frontend running on :3000 (Terminal 3)
âœ… Contract deployed (deployment.json exists)
âœ… MongoDB connected
âœ… Blockchain service initialized
âœ… Can create batch and see transaction hash
âœ… Can verify batch on consumer page

## ðŸ’¡ Pro Tips

- Use local Hardhat for the implemented prototype
- Keep private keys in .env, NEVER commit
- Sepolia is optional future work and was not used
- No Sepolia Etherscan transaction exists
- Use mock transactions when no local chain is configured
- Check blockchain service logs for debugging
- Use verification script after any changes

## ðŸ“ž Quick Help

**Issue:** Contract deployment fails
**Fix:** Ensure the local Hardhat node is running and `--network localhost` is used

**Issue:** Frontend can't connect to backend
**Fix:** Check REACT_APP_API_URL in frontend/.env

**Issue:** Blockchain verification shows "not verified"
**Fix:** Ensure contract deployed and transaction confirmed

**Issue:** MongoDB connection timeout
**Fix:** Whitelist your IP in MongoDB Atlas

---

**âš¡ You're all set! Happy farming! ðŸŒ¾**

