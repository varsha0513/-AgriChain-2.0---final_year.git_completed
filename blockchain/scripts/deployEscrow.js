const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

function updateEnvFile(filePath, key, value) {
  const line = `${key}=${value}`;

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, `${line}\n`);
    return;
  }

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
  const MarketplaceEscrow = await hre.ethers.getContractFactory("MarketplaceEscrow");
  const escrow = await MarketplaceEscrow.deploy();
  await escrow.waitForDeployment();

  const address = await escrow.getAddress();
  const network = await hre.ethers.provider.getNetwork();
  const [deployer] = await hre.ethers.getSigners();

  const output = {
    address,
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
  };

  const outPath = path.join(__dirname, "..", "escrow-deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));

  const backendEnvPath = path.join(__dirname, "../../backend/.env");
  updateEnvFile(backendEnvPath, "ESCROW_CONTRACT_ADDRESS", address);

  console.log(`MarketplaceEscrow deployed to: ${address}`);
  console.log(`Network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployment written to: ${outPath}`);
  console.log(`Backend .env updated: ESCROW_CONTRACT_ADDRESS=${address}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
