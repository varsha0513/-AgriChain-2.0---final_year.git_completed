const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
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

function writeFrontendArtifact(filePath, address, abi) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify({ address, abi }, null, 2));
}

function normalize(value) {
  return String(value || "").toLowerCase();
}

async function main() {
  const supplyChainDeploymentPath = path.join(__dirname, "..", "deployment.json");
  const supplyChainDeployment = readJson(supplyChainDeploymentPath);
  if (!supplyChainDeployment?.address) {
    throw new Error("SupplyChain deployment.json with an address is required");
  }

  const previousSettlement = readJson(
    path.join(__dirname, "..", "crop-sale-settlement-deployment.json")
  );
  const previousMicroloan = readJson(
    path.join(__dirname, "..", "microloan-deployment.json")
  );

  const network = await hre.ethers.provider.getNetwork();
  if (
    supplyChainDeployment.chainId &&
    String(supplyChainDeployment.chainId) !== network.chainId.toString()
  ) {
    throw new Error(
      `SupplyChain deployment chain ${supplyChainDeployment.chainId} does not match connected chain ${network.chainId}`
    );
  }

  const [deployer] = await hre.ethers.getSigners();
  const supplyChainAddress = supplyChainDeployment.address;

  console.log(`Deploying Phase 6 contracts on existing ${hre.network.name} chain ${network.chainId}`);
  console.log(`Preserving SupplyChain at ${supplyChainAddress}`);

  let microloan;
  let settlement;
  let microloanAddress;
  let settlementAddress;
  let microloanTxHash;
  let settlementTxHash;
  let linkMicroloanTx;
  let linkSettlementTx;

  const existingMicroloan = process.env.PHASE6_MICROLOAN_ADDRESS;
  const existingSettlement = process.env.PHASE6_SETTLEMENT_ADDRESS;

  if (existingMicroloan && existingSettlement) {
    microloanAddress = existingMicroloan;
    settlementAddress = existingSettlement;
    microloan = await hre.ethers.getContractAt("Microloan", microloanAddress);
    settlement = await hre.ethers.getContractAt("CropSaleSettlement", settlementAddress);
    microloanTxHash = process.env.PHASE6_MICROLOAN_TX_HASH || "";
    settlementTxHash = process.env.PHASE6_SETTLEMENT_TX_HASH || "";
    console.log(`Reusing deployed Microloan at ${microloanAddress}`);
    console.log(`Reusing deployed CropSaleSettlement at ${settlementAddress}`);
  } else {
    const Microloan = await hre.ethers.getContractFactory("Microloan");
    microloan = await Microloan.deploy();
    await microloan.waitForDeployment();
    microloanAddress = await microloan.getAddress();
    microloanTxHash = microloan.deploymentTransaction()?.hash || "";

    const CropSaleSettlement = await hre.ethers.getContractFactory("CropSaleSettlement");
    settlement = await CropSaleSettlement.deploy(supplyChainAddress);
    await settlement.waitForDeployment();
    settlementAddress = await settlement.getAddress();
    settlementTxHash = settlement.deploymentTransaction()?.hash || "";
  }

  const microloanBlockNumber = microloanTxHash
    ? (await hre.ethers.provider.getTransactionReceipt(microloanTxHash))?.blockNumber || 0
    : 0;
  const settlementBlockNumber = settlementTxHash
    ? (await hre.ethers.provider.getTransactionReceipt(settlementTxHash))?.blockNumber || 0
    : 0;

  if (normalize(await settlement.microloan()) !== normalize(microloanAddress)) {
    linkMicroloanTx = await settlement.setMicroloan(microloanAddress);
    await linkMicroloanTx.wait();
  }
  if (normalize(await microloan.authorizedSettlement()) !== normalize(settlementAddress)) {
    linkSettlementTx = await microloan.setAuthorizedSettlement(settlementAddress);
    await linkSettlementTx.wait();
  }
  const configurationBlockNumber = await hre.ethers.provider.getBlockNumber();

  const microloanArtifact = await hre.artifacts.readArtifact("Microloan");
  const settlementArtifact = await hre.artifacts.readArtifact("CropSaleSettlement");
  const microloanCode = await hre.ethers.provider.getCode(microloanAddress);
  const settlementCode = await hre.ethers.provider.getCode(settlementAddress);

  const checks = {
    microloanBytecodeMatches: normalize(microloanCode) === normalize(microloanArtifact.deployedBytecode),
    settlementBytecodeSizeMatches:
      settlementCode.length === settlementArtifact.deployedBytecode.length,
    microloanHasCode: microloanCode !== "0x",
    settlementHasCode: settlementCode !== "0x",
    settlementLinkedToMicroloan:
      normalize(await settlement.microloan()) === normalize(microloanAddress),
    microloanLinkedToSettlement:
      normalize(await microloan.authorizedSettlement()) === normalize(settlementAddress),
    settlementSupplyChainMatches:
      normalize(await settlement.supplyChain()) === normalize(supplyChainAddress),
    microloanOwnerIsDeployer: normalize(await microloan.owner()) === normalize(deployer.address),
    settlementOwnerIsDeployer: normalize(await settlement.owner()) === normalize(deployer.address),
  };

  const failed = Object.entries(checks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  if (failed.length > 0) {
    throw new Error(`Phase 6 deployment verification failed: ${failed.join(", ")}`);
  }

  const timestamp = new Date().toISOString();
  const microloanOutput = {
    address: microloanAddress,
    contract: "Microloan",
    phase: "Phase 6",
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp,
    blockNumber: microloanBlockNumber,
    transactionHash: microloanTxHash,
    authorizedSettlement: settlementAddress,
    testLedger: true,
    amountUnit: "paise represented in wei",
    previousAddress: previousMicroloan?.address || "",
  };
  const settlementOutput = {
    address: settlementAddress,
    supplyChainAddress,
    microloanAddress,
    contract: "CropSaleSettlement",
    phase: "Phase 6",
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp,
    blockNumber: settlementBlockNumber,
    transactionHash: settlementTxHash,
    previousAddress: previousSettlement?.address || "",
  };
  const combinedOutput = {
    phase: "Phase 6",
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp,
    supplyChainAddress,
    microloanAddress,
    settlementAddress,
    microloanTransactionHash: microloanTxHash,
    settlementTransactionHash: settlementTxHash,
    linkMicroloanTransactionHash: linkMicroloanTx?.hash || "",
    linkSettlementTransactionHash: linkSettlementTx?.hash || "",
    microloanBlockNumber,
    settlementBlockNumber,
    configurationBlockNumber,
    previousMicroloanAddress: previousMicroloan?.address || "",
    previousSettlementAddress: previousSettlement?.address || "",
    checks,
  };

  fs.writeFileSync(
    path.join(__dirname, "..", "microloan-deployment.json"),
    JSON.stringify(microloanOutput, null, 2)
  );
  fs.writeFileSync(
    path.join(__dirname, "..", "crop-sale-settlement-deployment.json"),
    JSON.stringify(settlementOutput, null, 2)
  );
  fs.writeFileSync(
    path.join(__dirname, "..", "phase6-deployment.json"),
    JSON.stringify(combinedOutput, null, 2)
  );

  writeFrontendArtifact(
    path.join(__dirname, "../../frontend/src/contracts/Microloan.json"),
    microloanAddress,
    microloanArtifact.abi
  );
  writeFrontendArtifact(
    path.join(__dirname, "../../frontend/src/contracts/CropSaleSettlement.json"),
    settlementAddress,
    settlementArtifact.abi
  );

  updateEnvFile(path.join(__dirname, "../../backend/.env"), {
    MICROLOAN_CONTRACT_ADDRESS: microloanAddress,
    CROP_SALE_SETTLEMENT_ADDRESS: settlementAddress,
  });
  updateEnvFile(path.join(__dirname, "../../frontend/.env"), {
    REACT_APP_MICROLOAN_CONTRACT_ADDRESS: microloanAddress,
    REACT_APP_CROP_SALE_SETTLEMENT_ADDRESS: settlementAddress,
  });

  console.log(`Microloan deployed to: ${microloanAddress}`);
  console.log(`CropSaleSettlement deployed to: ${settlementAddress}`);
  console.log(`Microloan authorized settlement: ${settlementAddress}`);
  console.log(`Settlement linked microloan: ${microloanAddress}`);
  console.log(`Verified bytecode and cross-contract configuration: ${JSON.stringify(checks)}`);
  console.log("Updated deployment files, frontend ABIs, backend env and frontend env.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
