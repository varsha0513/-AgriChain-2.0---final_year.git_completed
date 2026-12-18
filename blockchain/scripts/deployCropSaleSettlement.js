const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

function updateEnvFile(filePath, key, value) {
  if (!fs.existsSync(filePath)) return;

  const line = `${key}=${value}`;
  const current = fs.readFileSync(filePath, "utf8");
  const matcher = new RegExp(`^${key}=.*$`, "m");

  if (matcher.test(current)) {
    fs.writeFileSync(filePath, current.replace(matcher, line));
  } else {
    const trimmed = current.endsWith("\n") ? current : `${current}\n`;
    fs.writeFileSync(filePath, `${trimmed}${line}\n`);
  }
}

async function main() {
  const supplyChainPath = path.join(__dirname, "..", "deployment.json");
  if (!fs.existsSync(supplyChainPath)) {
    throw new Error("SupplyChain deployment.json is required before deploying CropSaleSettlement");
  }

  const supplyChainDeployment = JSON.parse(fs.readFileSync(supplyChainPath, "utf8"));
  const supplyChainAddress = supplyChainDeployment.address;
  if (!supplyChainAddress) {
    throw new Error("SupplyChain deployment address is missing");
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

  const CropSaleSettlement = await hre.ethers.getContractFactory("CropSaleSettlement");
  const settlement = await CropSaleSettlement.deploy(supplyChainAddress);
  await settlement.waitForDeployment();

  const address = await settlement.getAddress();
  const [deployer] = await hre.ethers.getSigners();

  const output = {
    address,
    supplyChainAddress,
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    blockNumber: await hre.ethers.provider.getBlockNumber(),
  };

  const outPath = path.join(__dirname, "..", "crop-sale-settlement-deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));

  updateEnvFile(
    path.join(__dirname, "../../backend/.env"),
    "CROP_SALE_SETTLEMENT_ADDRESS",
    address
  );
  updateEnvFile(
    path.join(__dirname, "../../frontend/.env"),
    "REACT_APP_CROP_SALE_SETTLEMENT_ADDRESS",
    address
  );

  const artifactPath = path.join(
    __dirname,
    "../artifacts/contracts/CropSaleSettlement.sol/CropSaleSettlement.json"
  );
  const frontendArtifactPath = path.join(
    __dirname,
    "../../frontend/src/contracts/CropSaleSettlement.json"
  );
  if (fs.existsSync(artifactPath)) {
    const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
    fs.writeFileSync(
      frontendArtifactPath,
      JSON.stringify({ address, abi: artifact.abi }, null, 2)
    );
  }

  console.log(`CropSaleSettlement deployed to: ${address}`);
  console.log(`Linked SupplyChain: ${supplyChainAddress}`);
  console.log(`Network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployment written to: ${outPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
