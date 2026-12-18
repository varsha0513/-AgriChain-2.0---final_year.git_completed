/**
 * Audit measurement harness (Phase 3 evidence).
 *
 * Deploys both contracts on the in-process Hardhat network and records, for
 * every state-changing operation: transaction hash, block number, gas used,
 * and wall-clock send->receipt latency. Also runs a sequential stress loop to
 * measure local test-chain throughput and records intentional reverts so a
 * success/failure rate can be computed from measured data.
 *
 * Every number written by this script comes from an actual receipt or timer.
 * Nothing is estimated. Output: audit/gas-results.json
 */
const fs = require('fs');
const path = require('path');
const hre = require('hardhat');

const OUT_DIR = path.join(__dirname, '..', '..', 'audit');
const OUT_FILE = path.join(OUT_DIR, 'gas-results.json');

const results = {
  generatedAt: new Date().toISOString(),
  network: null,
  contracts: {},
  operations: [],
  failures: [],
  stress: null,
  notes: [],
};

const now = () => Number(process.hrtime.bigint()) / 1e6;

async function measure(label, opts, fn) {
  const started = now();
  try {
    const tx = await fn();
    const receipt = await tx.wait();
    const latencyMs = Number((now() - started).toFixed(3));
    const record = {
      label,
      requestedName: opts.requestedName,
      contract: opts.contract,
      solidityFunction: opts.function,
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed.toString(),
      latencyMs,
      status: Number(receipt.status) === 1 ? 'SUCCESS' : 'FAILED',
    };
    results.operations.push(record);
    return receipt;
  } catch (error) {
    const latencyMs = Number((now() - started).toFixed(3));
    results.failures.push({
      label,
      requestedName: opts.requestedName,
      contract: opts.contract,
      solidityFunction: opts.function,
      latencyMs,
      status: 'FAILED',
      error: String(error.message || error).slice(0, 500),
    });
    return null;
  }
}

async function main() {
  const signers = await hre.ethers.getSigners();
  const [ownerFarmer, distributor, transport, retailer, consumer] = signers;

  const network = await hre.ethers.provider.getNetwork();
  results.network = {
    name: hre.network.name,
    chainId: network.chainId.toString(),
  };

  const supplyChain = await (await hre.ethers.getContractFactory('SupplyChain')).deploy();
  await supplyChain.waitForDeployment();
  const escrow = await (await hre.ethers.getContractFactory('MarketplaceEscrow')).deploy();
  await escrow.waitForDeployment();

  results.contracts.SupplyChain = await supplyChain.getAddress();
  results.contracts.MarketplaceEscrow = await escrow.getAddress();

  const scOwner = supplyChain.connect(ownerFarmer);
  const scDist = supplyChain.connect(distributor);
  const scTrans = supplyChain.connect(transport);

  const Role = { Farmer: 1, Distributor: 2, Transport: 3, Retailer: 4, Consumer: 5 };

  await (await scOwner.assignRole(distributor.address, Role.Distributor)).wait();
  await (await scOwner.assignRole(transport.address, Role.Transport)).wait();
  await (await scOwner.assignRole(retailer.address, Role.Retailer)).wait();
  await (await scOwner.assignRole(consumer.address, Role.Consumer)).wait();

  const batchId = 'AUDIT-BATCH-1';

  await measure('registerBatch', {
    requestedName: 'registerBatch',
    contract: 'SupplyChain',
    function: 'createBatch(string,string)',
  }, () => scOwner.createBatch(batchId, 'QmAUDITMETADATA'));

  await measure('recordQuality(farmer)', {
    requestedName: '(not requested)',
    contract: 'SupplyChain',
    function: 'recordQuality(string,string)',
  }, () => scOwner.recordQuality(batchId, 'QmAUDITQUALITYFARMER'));

  // Authorization probe: the Farmer who created the batch attempts a transfer.
  await measure('transferBatch(farmer, unauthorized)', {
    requestedName: 'transferOwnership (SupplyChain equivalent probe)',
    contract: 'SupplyChain',
    function: 'transferBatch(string,address,string)',
  }, () => scOwner.transferBatch(batchId, distributor.address, 'Farmer tries to hand off'));

  // Promote the owner to Distributor so the (otherwise unreachable) transfer path
  // can be measured. This role change is required precisely because a Farmer
  // cannot call transferBatch.
  await (await scOwner.assignRole(ownerFarmer.address, Role.Distributor)).wait();

  await measure('transferOwnership(SupplyChain transferBatch)', {
    requestedName: 'transferOwnership',
    contract: 'SupplyChain',
    function: 'transferBatch(string,address,string)',
  }, () => scOwner.transferBatch(batchId, distributor.address, 'Handed to distributor'));

  await measure('updateShipment', {
    requestedName: 'updateShipment',
    contract: 'SupplyChain',
    function: 'updateStatus(string,string,string)',
  }, () => scTrans.updateStatus(batchId, 'In Transit', 'Audit Waypoint'));

  await measure('assignTransporter', {
    requestedName: '(not requested)',
    contract: 'SupplyChain',
    function: 'assignTransporter(string,address)',
  }, () => scDist.assignTransporter(batchId, transport.address));

  await measure('recordQuality(distributor)', {
    requestedName: '(not requested)',
    contract: 'SupplyChain',
    function: 'recordQuality(string,string)',
  }, () => scDist.recordQuality(batchId, 'QmAUDITQUALITYDIST'));

  await measure('confirmDelivery(SupplyChain)', {
    requestedName: '(not requested)',
    contract: 'SupplyChain',
    function: 'confirmDelivery(string,string)',
  }, () => scTrans.confirmDelivery(batchId, 'Audit Receiver'));

  const escOwner = escrow.connect(ownerFarmer);
  const escBuyer = escrow.connect(consumer);
  const value = hre.ethers.parseEther('0.01');

  await measure('createEscrow', {
    requestedName: 'createEscrow',
    contract: 'MarketplaceEscrow',
    function: 'createOrder(string,address) payable',
  }, () => escBuyer.createOrder('AUDIT-ORDER-1', retailer.address, { value }));

  await measure('confirmDelivery(Escrow)', {
    requestedName: '(not requested)',
    contract: 'MarketplaceEscrow',
    function: 'confirmDelivery(string)',
  }, () => escBuyer.confirmDelivery('AUDIT-ORDER-1'));

  await measure('releaseEscrow', {
    requestedName: 'releaseEscrow',
    contract: 'MarketplaceEscrow',
    function: 'releasePayment(string)',
  }, () => escBuyer.releasePayment('AUDIT-ORDER-1'));

  await measure('createEscrow(order-2)', {
    requestedName: '(not requested)',
    contract: 'MarketplaceEscrow',
    function: 'createOrder(string,address) payable',
  }, () => escBuyer.createOrder('AUDIT-ORDER-2', retailer.address, { value }));

  await measure('raiseDispute', {
    requestedName: '(not requested)',
    contract: 'MarketplaceEscrow',
    function: 'raiseDispute(string,string)',
  }, () => escBuyer.raiseDispute('AUDIT-ORDER-2', 'Damaged goods'));

  await measure('refundEscrow(resolveDispute->refund)', {
    requestedName: 'refundEscrow',
    contract: 'MarketplaceEscrow',
    function: 'resolveDispute(string,bool)',
  }, () => escOwner.resolveDispute('AUDIT-ORDER-2', false));

  await measure('createEscrow(order-3)', {
    requestedName: '(not requested)',
    contract: 'MarketplaceEscrow',
    function: 'createOrder(string,address) payable',
  }, () => escBuyer.createOrder('AUDIT-ORDER-3', retailer.address, { value }));

  await measure('raiseDispute(order-3)', {
    requestedName: '(not requested)',
    contract: 'MarketplaceEscrow',
    function: 'raiseDispute(string,string)',
  }, () => escBuyer.raiseDispute('AUDIT-ORDER-3', 'Damaged goods'));

  await measure('refundEscrow(refund)', {
    requestedName: 'refundEscrow',
    contract: 'MarketplaceEscrow',
    function: 'refund(string)',
  }, () => escOwner.refund('AUDIT-ORDER-3'));

  await measure('transferOwnership(Escrow)', {
    requestedName: 'transferOwnership',
    contract: 'MarketplaceEscrow',
    function: 'transferOwnership(address)',
  }, () => escOwner.transferOwnership(ownerFarmer.address));

  // Local throughput: sequential escrow creations, each awaiting its receipt.
  const STRESS_N = 100;
  const stressValue = 1n;
  let stressOk = 0;
  let stressFail = 0;
  const stressStarted = now();
  for (let i = 0; i < STRESS_N; i += 1) {
    try {
      const tx = await escBuyer.createOrder(`STRESS-${i}`, retailer.address, { value: stressValue });
      const receipt = await tx.wait();
      if (Number(receipt.status) === 1) stressOk += 1;
      else stressFail += 1;
    } catch (error) {
      stressFail += 1;
      if (stressFail <= 3) {
        results.failures.push({
          label: `stress-${i}`,
          contract: 'MarketplaceEscrow',
          solidityFunction: 'createOrder(string,address) payable',
          status: 'FAILED',
          error: String(error.message || error).slice(0, 300),
        });
      }
    }
  }
  const stressElapsedMs = now() - stressStarted;
  results.stress = {
    operation: 'createOrder(string,address) payable',
    contract: 'MarketplaceEscrow',
    attempts: STRESS_N,
    success: stressOk,
    failed: stressFail,
    elapsedMs: Number(stressElapsedMs.toFixed(3)),
    throughputTxPerSec: Number((stressOk / (stressElapsedMs / 1000)).toFixed(3)),
    note: 'Sequential, await-receipt-each loop on the in-process Hardhat network (automine). Not a Sepolia measurement.',
  };

  results.notes.push('All gas/latency values are read from receipts produced by the in-process Hardhat network during this run.');
  results.notes.push('Sepolia/localhost RPC latency and Sepolia gas are NOT measured because no live testnet transactions were permitted.');
  results.notes.push('Latency is wall-clock send->receipt on the local in-process network and is not representative of a public network.');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(results, null, 2));

  console.log(JSON.stringify(results, null, 2));
  console.log(`\nSaved: ${OUT_FILE}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
