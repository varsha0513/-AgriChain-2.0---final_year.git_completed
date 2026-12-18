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
  const Microloan = await hre.ethers.getContractFactory("Microloan");
  const microloan = await Microloan.deploy();
  await microloan.waitForDeployment();

  const address = await microloan.getAddress();
  const network = await hre.ethers.provider.getNetwork();
  const [deployer] = await hre.ethers.getSigners();

  const output = {
    address,
    contract: "Microloan",
    network: hre.network.name,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    blockNumber: await hre.ethers.provider.getBlockNumber(),
    testLedger: true,
    amountUnit: "paise represented in wei",
  };

  const outPath = path.join(__dirname, "..", "microloan-deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));

  updateEnvFile(
    path.join(__dirname, "../../backend/.env"),
    "MICROLOAN_CONTRACT_ADDRESS",
    address
  );
  updateEnvFile(
    path.join(__dirname, "../../frontend/.env"),
    "REACT_APP_MICROLOAN_CONTRACT_ADDRESS",
    address
  );

  const artifactPath = path.join(
    __dirname,
    "../artifacts/contracts/Microloan.sol/Microloan.json"
  );
  const frontendArtifactDir = path.join(__dirname, "../../frontend/src/contracts");
  const frontendArtifactPath = path.join(frontendArtifactDir, "Microloan.json");
  if (fs.existsSync(artifactPath)) {
    if (!fs.existsSync(frontendArtifactDir)) {
      fs.mkdirSync(frontendArtifactDir, { recursive: true });
    }
    const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
    fs.writeFileSync(
      frontendArtifactPath,
      JSON.stringify({ address, abi: artifact.abi }, null, 2)
    );
  }

  console.log(`Microloan deployed to: ${address}`);
  console.log(`Network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployment written to: ${outPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
