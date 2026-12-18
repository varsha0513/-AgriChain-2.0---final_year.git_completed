const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DEPLOYMENT_PATH = path.join(ROOT, "evidence-registry-deployment.json");
const BACKEND_ABI_PATH = path.join(__dirname, "..", "..", "backend", "abi", "EvidenceRegistry.json");
const FRONTEND_ARTIFACT_PATH = path.join(
  __dirname,
  "..",
  "..",
  "frontend",
  "src",
  "contracts",
  "EvidenceRegistry.json"
);

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function updateEnvFile(filePath, values) {
  if (!fs.existsSync(filePath)) return;
  let current = fs.readFileSync(filePath, "utf8");
  for (const [key, value] of Object.entries(values)) {
    const matcher = new RegExp(`^${key}=.*$`, "m");
    const line = `${key}=${value}`;
    if (matcher.test(current)) {
      current = current.replace(matcher, line);
    } else {
      current = `${current.endsWith("\n") ? current : `${current}\n`}${line}\n`;
    }
  }
  fs.writeFileSync(filePath, current);
}

async function snapshotContracts(addresses) {
  const provider = hre.ethers.provider;
  const entries = [];
  for (const [label, address] of Object.entries(addresses)) {
    if (!address) continue;
    const code = await provider.getCode(address);
    const balance = await provider.getBalance(address);
    entries.push({
      label,
      address,
      deployed: code !== "0x",
      codeHash: hre.ethers.keccak256(code),
      codeBytes: Math.max(0, (code.length - 2) / 2),
      balanceWei: balance.toString(),
    });
  }
  return entries;
}

async function main() {
  const supplyChainDeployment = readJson(path.join(ROOT, "deployment.json"));
  if (!supplyChainDeployment?.address) {
    throw new Error("blockchain/deployment.json with a SupplyChain address is required");
  }

  const network = await hre.ethers.provider.getNetwork();
  if (
    supplyChainDeployment.chainId &&
    String(supplyChainDeployment.chainId) !== network.chainId.toString()
  ) {
    throw new Error(
      `SupplyChain deployment chain ${supplyChainDeployment.chainId} does not match connected chain ${network.chainId}`
    );
  }

  const escrowDeployment = readJson(path.join(ROOT, "escrow-deployment.json")) || {};
  const settlementDeployment = readJson(path.join(ROOT, "crop-sale-settlement-deployment.json")) || {};
  const microloanDeployment = readJson(path.join(ROOT, "microloan-deployment.json")) || {};
  const phase6Deployment = readJson(path.join(ROOT, "phase6-deployment.json")) || {};

  const existingAddresses = {
    SupplyChain: supplyChainDeployment.address,
    MarketplaceEscrow: escrowDeployment.address,
    CropSaleSettlement: settlementDeployment.address,
    Microloan: microloanDeployment.address,
  };

  const [deployer] = await hre.ethers.getSigners();
  const provider = hre.ethers.provider;

  console.log(`Deploying EvidenceRegistry on ${hre.network.name} (chain ${network.chainId})`);
  console.log(`Preserving existing contracts:`);
  for (const [label, address] of Object.entries(existingAddresses)) {
    console.log(`  ${label}: ${address || "(not configured)"}`);
  }

  const preSnapshot = await snapshotContracts(existingAddresses);
  const preBlockNumber = await provider.getBlockNumber();

  const artifact = await hre.artifacts.readArtifact("EvidenceRegistry");
  let address = (process.env.EVIDENCE_REGISTRY_ADDRESS || "").trim();
  let deployed = false;
  let transactionHash = "";
  let blockNumber = 0;

  if (!process.env.FORCE_REDEPLOY_EVIDENCE_REGISTRY && address) {
    const code = await provider.getCode(address);
    if (code !== "0x") {
      const previous = readJson(DEPLOYMENT_PATH) || {};
      transactionHash = previous.transactionHash || "";
      blockNumber = previous.blockNumber || 0;
      console.log(`Reusing existing EvidenceRegistry at ${address}`);
    } else {
      address = "";
    }
  }

  if (!address) {
    const factory = await hre.ethers.getContractFactory("EvidenceRegistry");
    const contract = await factory.deploy();
    await contract.waitForDeployment();
    address = await contract.getAddress();
    const receipt = await contract.deploymentTransaction().wait();
    transactionHash = receipt.hash;
    blockNumber = receipt.blockNumber;
    deployed = true;
    console.log(`EvidenceRegistry deployed at ${address}`);
    console.log(`  transaction: ${transactionHash}`);
    console.log(`  block: ${blockNumber}`);
    console.log(`  deployer/owner/issuer: ${deployer.address}`);
  }

  const contract = await hre.ethers.getContractAt("EvidenceRegistry", address);
  const owner = await contract.owner();
  const deployerIsIssuer = await contract.issuers(deployer.address);
  const deployerIsAdmin = await contract.admins(deployer.address);

  const postSnapshot = await snapshotContracts(existingAddresses);
  const postBlockNumber = await provider.getBlockNumber();

  const preserved = preSnapshot.every((entry) => {
    const after = postSnapshot.find((candidate) => candidate.address === entry.address);
    return (
      after &&
      after.deployed === entry.deployed &&
      after.codeHash === entry.codeHash &&
      after.balanceWei === entry.balanceWei
    );
  });

  if (!preserved) {
    throw new Error(
      "Existing contract state changed during deployment; stop and investigate before using this registry"
    );
  }

  const deployment = {
    contractName: "EvidenceRegistry",
    address,
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    owner,
    deployerIsAdmin,
    deployerIsIssuer,
    transactionHash,
    blockNumber,
    deployedAt: new Date().toISOString(),
    preset: "digest-only; no personal, financial, or GPS data on-chain",
    statuses: ["Active", "Superseded", "Revoked"],
    preDeployment: {
      blockNumber: preBlockNumber,
      contracts: preSnapshot,
    },
    postDeployment: {
      blockNumber: postBlockNumber,
      contracts: postSnapshot,
      preservedExistingContracts: true,
    },
    abi: artifact.abi,
  };

  writeJson(DEPLOYMENT_PATH, deployment);
  writeJson(path.join(__dirname, "..", "..", "backend", "deployment.evidence-registry.json"), deployment);
  writeJson(BACKEND_ABI_PATH, { address, abi: artifact.abi });
  writeJson(FRONTEND_ARTIFACT_PATH, { address, abi: artifact.abi });

  updateEnvFile(path.join(__dirname, "..", "..", "backend", ".env"), {
    EVIDENCE_REGISTRY_ADDRESS: address,
    EVIDENCE_REGISTRY_CHAIN_ID: network.chainId.toString(),
  });
  updateEnvFile(path.join(__dirname, "..", "..", "backend", ".env.example"), {
    EVIDENCE_REGISTRY_ADDRESS: "",
    EVIDENCE_REGISTRY_CHAIN_ID: "",
  });
  updateEnvFile(path.join(__dirname, "..", ".env"), {
    EVIDENCE_REGISTRY_ADDRESS: address,
    EVIDENCE_REGISTRY_CHAIN_ID: network.chainId.toString(),
  });

  console.log(`Existing contracts preserved: ${preserved}`);
  console.log(`EvidenceRegistry owner: ${owner}`);
  console.log(`Deployment recorded at ${DEPLOYMENT_PATH}`);
  console.log(`Backend ABI written to ${BACKEND_ABI_PATH}`);
  console.log(`Frontend artifact written to ${FRONTEND_ARTIFACT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
