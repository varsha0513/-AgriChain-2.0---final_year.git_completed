import React, { useCallback, useEffect, useState } from 'react';
import { ethers } from 'ethers';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Box,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Loader2,
  MapPin,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Truck,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supplyChainAPI } from '../services/api';
import SupplyChainArtifact from '../contracts/SupplyChain.json';

const contractAddress =
  process.env.REACT_APP_CONTRACT_ADDRESS || SupplyChainArtifact.address;

const expectedChainId = process.env.REACT_APP_CHAIN_ID;
const contractAbi = SupplyChainArtifact.abi || [];

const statusColors = {
  Created: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Available: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Assigned to Transport': 'bg-blue-100 text-blue-800 border-blue-200',
  'In Transit': 'bg-amber-100 text-amber-800 border-amber-200',
  'Delivered to Retailer': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  'Accepted by Retailer': 'bg-green-100 text-green-800 border-green-200',
};

const shipmentColors = {
  Assigned: 'bg-blue-100 text-blue-800',
  Accepted: 'bg-sky-100 text-sky-800',
  'Picked Up': 'bg-amber-100 text-amber-800',
  'In Transit': 'bg-orange-100 text-orange-800',
  Delivered: 'bg-indigo-100 text-indigo-800',
  Received: 'bg-green-100 text-green-800',
};

const shortAddress = (value) =>
  value ? `${value.slice(0, 6)}...${value.slice(-4)}` : 'Not set';

const shortHash = (value) =>
  value ? `${value.slice(0, 10)}...${value.slice(-6)}` : 'Not recorded';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString();
};

const messageOf = (error) => {
  if (typeof error === 'string') return error;
  return error?.message || error?.error || 'Unable to complete the blockchain action';
};

const createBatchId = () =>
  `BATCH-${new Date().getFullYear()}-${Date.now().toString().slice(-8)}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

const emptyForm = () => ({
  batchId: createBatchId(),
  productName: '',
  quantity: '',
  unit: 'kg',
  price: '',
  harvestDate: new Date().toISOString().slice(0, 10),
  origin: '',
  qualityGrade: 'A',
  description: '',
});

const SummaryCard = ({ icon: Icon, label, value, tone }) => (
  <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
    <div className="flex items-center justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
        <p className="mt-1 text-2xl font-bold text-gray-900">{value ?? 0}</p>
      </div>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  </div>
);

const ChainTimeline = ({ events = [] }) => {
  if (!events.length) {
    return <p className="text-sm text-gray-500">No verified chain events recorded yet.</p>;
  }

  return (
    <div className="space-y-3">
      {events.map((event, index) => (
        <div key={`${event.txHash}-${index}`} className="flex gap-3">
          <div className="flex flex-col items-center">
            <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <BadgeCheck className="w-4 h-4" />
            </span>
            {index < events.length - 1 && <span className="w-px flex-1 bg-gray-200 my-1" />}
          </div>
          <div className="pb-3 min-w-0">
            <p className="text-sm font-semibold text-gray-900">{event.action}</p>
            <p className="text-xs text-gray-500">
              {event.eventName} by {event.actorRole || 'participant'} Â· {formatDate(event.timestamp)}
            </p>
            <a
              href={`https://sepolia.etherscan.io/tx/${event.txHash}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-xs font-mono text-emerald-700 hover:text-emerald-800"
              title="Local Hardhat transactions are not available on Etherscan"
            >
              {shortHash(event.txHash)}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      ))}
    </div>
  );
};

const SupplyChain = () => {
  const { user } = useAuth();
  const [batches, setBatches] = useState([]);
  const [summary, setSummary] = useState(null);
  const [participants, setParticipants] = useState({ distributors: [], transporters: [], retailers: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [distributorWallet, setDistributorWallet] = useState('');
  const [transporterWallet, setTransporterWallet] = useState('');
  const [retailerWallet, setRetailerWallet] = useState('');
  const [transferMessage, setTransferMessage] = useState('Crop batch transferred with on-chain ownership');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [transitLocation, setTransitLocation] = useState('');
  const [deliveryRecipient, setDeliveryRecipient] = useState('Retail Store Manager');
  const [receiptNotes, setReceiptNotes] = useState('Received in good condition');

  const role = user?.role;
  const canUseSupplyChain = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'].includes(role);

  const loadData = useCallback(async () => {
    if (!canUseSupplyChain) return;
    setLoading(true);
    setError('');
    try {
      const [batchRes, summaryRes] = await Promise.all([
        supplyChainAPI.listBatches(),
        supplyChainAPI.getSummary(),
      ]);
      setBatches(batchRes.data.batches || []);
      setSummary(summaryRes.data || null);

      if (role === 'Farmer') {
        const distributorRes = await supplyChainAPI.getParticipants('Distributor');
        const distributors = distributorRes.data.participants || [];
        setParticipants((current) => ({ ...current, distributors }));
        setDistributorWallet((current) => current || distributors[0]?.walletAddress || '');
      }

      if (role === 'Distributor') {
        const [transporterRes, retailerRes] = await Promise.all([
          supplyChainAPI.getParticipants('Transport'),
          supplyChainAPI.getParticipants('Retailer'),
        ]);
        const transporters = transporterRes.data.participants || [];
        const retailers = retailerRes.data.participants || [];
        setParticipants({ distributors: [], transporters, retailers });
        setTransporterWallet((current) => current || transporters[0]?.walletAddress || '');
        setRetailerWallet((current) => current || retailers[0]?.walletAddress || '');
      }
    } catch (loadError) {
      setError(messageOf(loadError));
    } finally {
      setLoading(false);
    }
  }, [canUseSupplyChain, role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const signedContract = useCallback(async () => {
    if (!window.ethereum) {
      throw new Error('MetaMask is required to sign supply chain transactions');
    }
    if (!contractAddress || !contractAbi.length) {
      throw new Error('Supply chain contract is not configured');
    }

    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    await browserProvider.send('eth_requestAccounts', []);
    const network = await browserProvider.getNetwork();
    if (expectedChainId && network.chainId.toString() !== expectedChainId) {
      throw new Error(`Wrong network. Switch MetaMask to chain ${expectedChainId}`);
    }

    const signer = await browserProvider.getSigner();
    const signerAddress = (await signer.getAddress()).toLowerCase();
    if (user?.walletAddress && signerAddress !== user.walletAddress.toLowerCase()) {
      throw new Error(
        `Connected wallet ${shortAddress(signerAddress)} does not match your registered wallet ${shortAddress(
          user.walletAddress
        )}`
      );
    }

    return new ethers.Contract(contractAddress, contractAbi, signer);
  }, [user]);

  const refresh = async (message) => {
    setNotice(message);
    await loadData();
  };

  const runAction = async (key, action) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const message = await action();
      await refresh(message || 'Blockchain action verified and saved');
    } catch (actionError) {
      setError(messageOf(actionError));
    } finally {
      setBusy('');
    }
  };

  const handleRegister = (event) => {
    event.preventDefault();
    runAction('register', async () => {
      const contract = await signedContract();
      const metadata = {
        batchId: form.batchId.trim(),
        productName: form.productName.trim(),
        quantity: Number(form.quantity),
        unit: form.unit,
        price: Number(form.price || 0),
        harvestDate: form.harvestDate,
        origin: form.origin.trim(),
        qualityGrade: form.qualityGrade.trim(),
        description: form.description.trim(),
        farmer: user.walletAddress,
        createdAt: new Date().toISOString(),
      };
      const ipfsHash = ethers.id(JSON.stringify(metadata));
      const tx = await contract.createBatch(metadata.batchId, ipfsHash);
      await tx.wait();
      await supplyChainAPI.createBatch({ ...metadata, ipfsHash, txHash: tx.hash });
      setForm(emptyForm());
      return 'Crop batch registered on-chain';
    });
  };

  const handleTransfer = (batch) => {
    runAction(`transfer-${batch.batchId}`, async () => {
      if (!distributorWallet) throw new Error('Select a distributor first');
      const contract = await signedContract();
      const tx = await contract.transferBatch(batch.batchId, distributorWallet, transferMessage);
      await tx.wait();
      await supplyChainAPI.transferBatch(batch.batchId, {
        toWallet: distributorWallet,
        updateMessage: transferMessage,
        txHash: tx.hash,
      });
      return 'Ownership transferred to the distributor';
    });
  };

  const handleAssign = (batch) => {
    runAction(`assign-${batch.batchId}`, async () => {
      if (!transporterWallet || !retailerWallet) {
        throw new Error('Select both a transporter and a retailer');
      }
      const contract = await signedContract();
      const tx = await contract.assignShipment(batch.batchId, transporterWallet, retailerWallet);
      await tx.wait();
      await supplyChainAPI.assignShipment(batch.batchId, {
        transporterWallet,
        retailerWallet,
        vehicleNumber,
        pickupLocation: pickupLocation || batch.location || '',
        txHash: tx.hash,
      });
      return 'Shipment assigned; distributor retains ownership until retailer receipt';
    });
  };

  const handleAccept = (batch) => {
    runAction(`accept-${batch.batchId}`, async () => {
      const contract = await signedContract();
      const tx = await contract.acceptTransportAssignment(batch.batchId);
      await tx.wait();
      await supplyChainAPI.acceptShipment(batch.batchId, { txHash: tx.hash });
      return 'Transport assignment accepted';
    });
  };

  const handlePickup = (batch) => {
    runAction(`pickup-${batch.batchId}`, async () => {
      const location = pickupLocation || batch.shipment?.pickupLocation || 'Farm gate';
      const contract = await signedContract();
      const tx = await contract.confirmPickup(batch.batchId, location);
      await tx.wait();
      await supplyChainAPI.confirmPickup(batch.batchId, { location, txHash: tx.hash });
      return 'Pickup confirmed; custody is now with the transporter';
    });
  };

  const handleTransit = (batch) => {
    runAction(`status-${batch.batchId}`, async () => {
      const location = transitLocation || batch.shipment?.currentLocation || 'In transit';
      const contract = await signedContract();
      const tx = await contract.updateShipmentStatus(batch.batchId, 'In transit', location);
      await tx.wait();
      await supplyChainAPI.updateStatus(batch.batchId, {
        status: 'In transit',
        location,
        txHash: tx.hash,
      });
      return 'Shipment location updated on-chain';
    });
  };

  const handleDeliver = (batch) => {
    runAction(`deliver-${batch.batchId}`, async () => {
      const contract = await signedContract();
      const tx = await contract.confirmDelivery(batch.batchId, deliveryRecipient);
      await tx.wait();
      await supplyChainAPI.confirmDelivery(batch.batchId, {
        recipientName: deliveryRecipient,
        txHash: tx.hash,
      });
      return 'Delivery confirmed by transporter';
    });
  };

  const handleReceipt = (batch) => {
    runAction(`receipt-${batch.batchId}`, async () => {
      const contract = await signedContract();
      const tx = await contract.confirmReceipt(batch.batchId, receiptNotes);
      await tx.wait();
      await supplyChainAPI.confirmReceipt(batch.batchId, {
        notes: receiptNotes,
        txHash: tx.hash,
      });
      return 'Receipt confirmed; ownership transferred to the retailer';
    });
  };

  const handleQuality = (batch) => {
    runAction(`quality-${batch.batchId}`, async () => {
      const qualityHash = ethers.id(`quality:${batch.batchId}:${Date.now()}`);
      const contract = await signedContract();
      const tx = await contract.recordQuality(batch.batchId, qualityHash);
      await tx.wait();
      await supplyChainAPI.recordQuality(batch.batchId, { qualityHash, txHash: tx.hash });
      return 'Quality evidence recorded on-chain';
    });
  };

  const canTransfer = (batch) =>
    role === 'Farmer' && batch.currentOwnerRole === 'Farmer' && batch.status === 'Created';
  const canAssign = (batch) =>
    role === 'Distributor' &&
    batch.currentOwnerRole === 'Distributor' &&
    batch.status === 'Available';
  const canTransportAct = (batch) =>
    role === 'Transport' && batch.shipment?.transporter?._id === user?._id;
  const canReceive = (batch) =>
    role === 'Retailer' &&
    batch.shipment?.recipient?._id === user?._id &&
    batch.shipment?.status === 'Delivered';

  const actionPanel = (() => {
    if (role === 'Farmer') {
      return (
        <div className="bg-white rounded-xl border border-emerald-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Sprout className="w-5 h-5 text-emerald-600" />
            <h2 className="font-semibold text-gray-900">Register a crop batch</h2>
          </div>
          <form onSubmit={handleRegister} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              className="input"
              value={form.batchId}
              onChange={(event) => setForm({ ...form, batchId: event.target.value })}
              placeholder="Batch ID"
              required
            />
            <input
              className="input"
              value={form.productName}
              onChange={(event) => setForm({ ...form, productName: event.target.value })}
              placeholder="Crop / product name"
              required
            />
            <input
              className="input"
              type="number"
              min="0.01"
              step="0.01"
              value={form.quantity}
              onChange={(event) => setForm({ ...form, quantity: event.target.value })}
              placeholder="Quantity"
              required
            />
            <select
              className="input"
              value={form.unit}
              onChange={(event) => setForm({ ...form, unit: event.target.value })}
            >
              <option value="kg">kg</option>
              <option value="tons">tons</option>
              <option value="pieces">pieces</option>
              <option value="liters">liters</option>
            </select>
            <input
              className="input"
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(event) => setForm({ ...form, price: event.target.value })}
              placeholder="Price per unit"
            />
            <input
              className="input"
              type="date"
              value={form.harvestDate}
              onChange={(event) => setForm({ ...form, harvestDate: event.target.value })}
            />
            <input
              className="input"
              value={form.origin}
              onChange={(event) => setForm({ ...form, origin: event.target.value })}
              placeholder="Farm / origin"
              required
            />
            <input
              className="input"
              value={form.qualityGrade}
              onChange={(event) => setForm({ ...form, qualityGrade: event.target.value })}
              placeholder="Quality grade"
            />
            <input
              className="input"
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Crop description"
            />
            <button
              type="submit"
              disabled={busy === 'register'}
              className="md:col-span-3 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy === 'register' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Sign and register on-chain
            </button>
          </form>
          <div className="mt-5 border-t border-gray-100 pt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              className="input"
              value={distributorWallet}
              onChange={(event) => setDistributorWallet(event.target.value)}
            >
              <option value="">Select distributor for transfers</option>
              {participants.distributors.map((participant) => (
                <option key={participant._id} value={participant.walletAddress}>
                  {participant.name} Â· {participant.organization || shortAddress(participant.walletAddress)}
                </option>
              ))}
            </select>
            <input
              className="input"
              value={transferMessage}
              onChange={(event) => setTransferMessage(event.target.value)}
              placeholder="Transfer note recorded on-chain"
            />
          </div>
        </div>
      );
    }

    if (role === 'Distributor') {
      return (
        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Box className="w-5 h-5 text-blue-600" />
            <h2 className="font-semibold text-gray-900">Assign a shipment</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              className="input"
              value={transporterWallet}
              onChange={(event) => setTransporterWallet(event.target.value)}
            >
              <option value="">Select transporter</option>
              {participants.transporters.map((participant) => (
                <option key={participant._id} value={participant.walletAddress}>
                  {participant.name} Â· {participant.organization || shortAddress(participant.walletAddress)}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={retailerWallet}
              onChange={(event) => setRetailerWallet(event.target.value)}
            >
              <option value="">Select retailer recipient</option>
              {participants.retailers.map((participant) => (
                <option key={participant._id} value={participant.walletAddress}>
                  {participant.name} Â· {participant.organization || shortAddress(participant.walletAddress)}
                </option>
              ))}
            </select>
            <input
              className="input"
              value={vehicleNumber}
              onChange={(event) => setVehicleNumber(event.target.value)}
              placeholder="Vehicle number"
            />
            <input
              className="input"
              value={pickupLocation}
              onChange={(event) => setPickupLocation(event.target.value)}
              placeholder="Pickup location"
            />
          </div>
          <p className="mt-3 text-xs text-gray-500">
            Ownership stays with the distributor until the assigned retailer confirms receipt.
          </p>
        </div>
      );
    }

    if (role === 'Transport') {
      return (
        <div className="bg-white rounded-xl border border-purple-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Truck className="w-5 h-5 text-purple-600" />
            <h2 className="font-semibold text-gray-900">Shipment controls</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              className="input"
              value={pickupLocation}
              onChange={(event) => setPickupLocation(event.target.value)}
              placeholder="Pickup location"
            />
            <input
              className="input"
              value={transitLocation}
              onChange={(event) => setTransitLocation(event.target.value)}
              placeholder="Current transit location"
            />
            <input
              className="input"
              value={deliveryRecipient}
              onChange={(event) => setDeliveryRecipient(event.target.value)}
              placeholder="Recipient name at delivery"
            />
          </div>
        </div>
      );
    }

    if (role === 'Retailer') {
      return (
        <div className="bg-white rounded-xl border border-orange-200 p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <PackageCheck className="w-5 h-5 text-orange-600" />
            <h2 className="font-semibold text-gray-900">Receipt confirmation</h2>
          </div>
          <input
            className="input"
            value={receiptNotes}
            onChange={(event) => setReceiptNotes(event.target.value)}
            placeholder="Receipt notes"
          />
          <p className="mt-3 text-xs text-gray-500">
            Confirming receipt is the point where on-chain ownership moves from distributor to retailer.
          </p>
        </div>
      );
    }

    return (
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-gray-600" />
          <h2 className="font-semibold text-gray-900">Admin read-only traceability</h2>
        </div>
        <p className="mt-2 text-sm text-gray-500">
          Admins can inspect verified crop batches and chain events but cannot sign participant actions.
        </p>
      </div>
    );
  })();

  if (!canUseSupplyChain) {
    return (
      <div className="max-w-3xl mx-auto py-16 px-4">
        <div className="bg-white border border-gray-200 rounded-xl p-8 text-center">
          <ShieldCheck className="w-12 h-12 text-gray-400 mx-auto" />
          <h1 className="mt-3 text-xl font-bold text-gray-900">Supply chain access is role-based</h1>
          <p className="mt-2 text-sm text-gray-500">
            Sign in as a farmer, distributor, transporter, retailer, or admin to use this workspace.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600">Verified crop movement</p>
          <h1 className="mt-1 text-3xl font-bold text-gray-900">Supply Chain Workspace</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600">
            Every action below is signed by your registered wallet. The backend checks the transaction receipt,
            contract, sender, event, batch, and resulting on-chain state before saving anything.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1">
              <UserRound className="w-3 h-3" /> {role}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 font-mono">
              {shortAddress(user?.walletAddress)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 font-mono">
              Contract {shortAddress(contractAddress)}
            </span>
          </div>
        </div>
        <button
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}
      {notice && (
        <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <SummaryCard icon={Box} label="Total" value={summary?.total} tone="bg-gray-100 text-gray-700" />
        <SummaryCard icon={Sprout} label="Registered" value={summary?.registered} tone="bg-emerald-100 text-emerald-700" />
        <SummaryCard icon={Truck} label="In transit" value={summary?.inTransit} tone="bg-amber-100 text-amber-700" />
        <SummaryCard icon={Activity} label="Delivered" value={summary?.delivered} tone="bg-indigo-100 text-indigo-700" />
        <SummaryCard icon={CheckCircle2} label="Received" value={summary?.received} tone="bg-green-100 text-green-700" />
        <SummaryCard
          icon={ArrowRight}
          label="Available"
          value={summary?.available}
          tone="bg-blue-100 text-blue-700"
        />
      </div>

      <div className="mt-6">{actionPanel}</div>

      <div className="mt-8 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Crop batches</h2>
          <p className="text-sm text-gray-500">{batches.length} verified batch records in your role view</p>
        </div>
      </div>

      {loading ? (
        <div className="mt-6 flex items-center justify-center rounded-xl border border-gray-200 bg-white py-16">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <span className="ml-2 text-sm text-gray-600">Loading verified batches...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-10 text-center">
          <Box className="w-10 h-10 text-gray-300 mx-auto" />
          <p className="mt-3 font-semibold text-gray-900">No crop batches yet</p>
          <p className="mt-1 text-sm text-gray-500">
            {role === 'Farmer'
              ? 'Register your first crop batch above.'
              : 'Batches will appear here after the previous participant signs the next chain action.'}
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {batches.map((batch) => {
            const shipment = batch.shipment || {};
            const isExpanded = expanded === batch.batchId;
            return (
              <div key={batch.batchId} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="p-5">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-gray-900">{batch.productName}</h3>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            statusColors[batch.status] || 'bg-gray-100 text-gray-700 border-gray-200'
                          }`}
                        >
                          {batch.status}
                        </span>
                        {shipment.status && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              shipmentColors[shipment.status] || 'bg-gray-100 text-gray-700'
                            }`}
                          >
                            Shipment: {shipment.status}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-gray-500">{batch.batchId}</p>
                      <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-2 text-sm text-gray-600">
                        <span className="inline-flex items-center gap-1">
                          <Sprout className="w-4 h-4 text-emerald-600" />
                          {batch.quantity} {batch.unit} Â· {batch.qualityGrade || 'Grade not set'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-4 h-4 text-orange-500" />
                          {batch.origin || batch.location || 'Origin not recorded'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="w-4 h-4 text-blue-500" />
                          {formatDate(batch.createdAt)}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                        <span>Owner: {batch.currentOwner?.name || 'Unknown'} ({batch.currentOwnerRole})</span>
                        <span>Farmer: {batch.farmer?.name || 'Unknown'}</span>
                        <span>Registration tx: {shortHash(batch.blockchain?.registrationTxHash)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      {canTransfer(batch) && (
                        <button
                          onClick={() => handleTransfer(batch)}
                          disabled={busy === `transfer-${batch.batchId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <ArrowRight className="w-3.5 h-3.5" /> Transfer to distributor
                        </button>
                      )}
                      {canAssign(batch) && (
                        <button
                          onClick={() => handleAssign(batch)}
                          disabled={busy === `assign-${batch.batchId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          <Truck className="w-3.5 h-3.5" /> Assign shipment
                        </button>
                      )}
                      {canTransportAct(batch) && shipment.status === 'Assigned' && (
                        <button
                          onClick={() => handleAccept(batch)}
                          disabled={busy === `accept-${batch.batchId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-60"
                        >
                          <BadgeCheck className="w-3.5 h-3.5" /> Accept
                        </button>
                      )}
                      {canTransportAct(batch) && shipment.status === 'Accepted' && (
                        <button
                          onClick={() => handlePickup(batch)}
                          disabled={busy === `pickup-${batch.batchId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                        >
                          <PackageCheck className="w-3.5 h-3.5" /> Confirm pickup
                        </button>
                      )}
                      {canTransportAct(batch) &&
                        ['Picked Up', 'In Transit'].includes(shipment.status) && (
                          <>
                            <button
                              onClick={() => handleTransit(batch)}
                              disabled={busy === `status-${batch.batchId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                            >
                              <MapPin className="w-3.5 h-3.5" /> Update transit
                            </button>
                            <button
                              onClick={() => handleDeliver(batch)}
                              disabled={busy === `deliver-${batch.batchId}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Confirm delivery
                            </button>
                          </>
                        )}
                      {canReceive(batch) && (
                        <button
                          onClick={() => handleReceipt(batch)}
                          disabled={busy === `receipt-${batch.batchId}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm receipt
                        </button>
                      )}
                      {['Farmer', 'Distributor', 'Transport', 'Retailer'].includes(role) &&
                        !['Accepted by Retailer'].includes(batch.status) && (
                          <button
                            onClick={() => handleQuality(batch)}
                            disabled={busy === `quality-${batch.batchId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" /> Record quality
                          </button>
                        )}
                      <button
                        onClick={() => setExpanded(isExpanded ? '' : batch.batchId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> {isExpanded ? 'Hide trace' : 'View trace'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-gray-600">
                    <div className="rounded-lg bg-gray-50 p-3">
                      <p className="font-semibold text-gray-800">Transporter</p>
                      <p>{shipment.transporter?.name || 'Not assigned'}</p>
                      <p className="font-mono text-gray-500">{shortAddress(shipment.transporterAddress)}</p>
                    </div>
                    <div className="rounded-lg bg-gray-50 p-3">
                      <p className="font-semibold text-gray-800">Retail recipient</p>
                      <p>{shipment.recipient?.name || 'Not assigned'}</p>
                      <p className="font-mono text-gray-500">{shortAddress(shipment.recipientAddress)}</p>
                    </div>
                    <div className="rounded-lg bg-gray-50 p-3">
                      <p className="font-semibold text-gray-800">Verified chain events</p>
                      <p>{batch.chainEvents?.length || 0} confirmed transactions</p>
                      <p className="text-gray-500">Last verified {formatDate(batch.blockchain?.lastVerifiedAt)}</p>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-gray-100 pt-4">
                      <div>
                        <h4 className="mb-3 text-sm font-semibold text-gray-900">Traceability timeline</h4>
                        <ChainTimeline events={batch.chainEvents || []} />
                      </div>
                      <div>
                        <h4 className="mb-3 text-sm font-semibold text-gray-900">Record details</h4>
                        <dl className="space-y-2 text-sm">
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Harvest date</dt>
                            <dd className="text-right text-gray-900">{formatDate(batch.harvestDate)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Origin</dt>
                            <dd className="text-right text-gray-900">{batch.origin || 'Not set'}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Current location</dt>
                            <dd className="text-right text-gray-900">
                              {shipment.currentLocation || batch.location || 'Not set'}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Pickup</dt>
                            <dd className="text-right text-gray-900">{formatDate(shipment.pickedUpAt)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Delivered</dt>
                            <dd className="text-right text-gray-900">{formatDate(shipment.deliveredAt)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Received</dt>
                            <dd className="text-right text-gray-900">{formatDate(shipment.receivedAt)}</dd>
                          </div>
                          <div className="flex justify-between gap-4">
                            <dt className="text-gray-500">Quality records</dt>
                            <dd className="text-right text-gray-900">{batch.qualityRecords?.length || 0}</dd>
                          </div>
                        </dl>
                        <Link
                          to={`/batch/${batch.batchId}`}
                          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                        >
                          Open consumer-facing batch page <ArrowRight className="w-4 h-4" />
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default SupplyChain;




