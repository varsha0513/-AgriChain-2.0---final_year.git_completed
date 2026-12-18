import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Banknote,
  CheckCircle2,
  Clock3,
  Coins,
  Link2,
  Loader2,
  Lock,
  PackageCheck,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sprout,
  Undo2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { cropSaleSettlementAPI, supplyChainAPI } from '../services/api';
import SettlementArtifact from '../contracts/CropSaleSettlement.json';

const envAddress = process.env.REACT_APP_CROP_SALE_SETTLEMENT_ADDRESS || '';
const envChainId = process.env.REACT_APP_CHAIN_ID || '';
const explorerBase = process.env.REACT_APP_EXPLORER_TX_BASE || '';

const statusStyles = {
  Created: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Locked: 'bg-amber-100 text-amber-800 border-amber-200',
  Disputed: 'bg-rose-100 text-rose-800 border-rose-200',
  Released: 'bg-green-100 text-green-800 border-green-200',
  Refunded: 'bg-slate-100 text-slate-800 border-slate-200',
  Cancelled: 'bg-gray-100 text-gray-700 border-gray-200',
};

const shortAddress = (value) =>
  value ? `${value.slice(0, 6)}...${value.slice(-4)}` : 'Not set';

const shortHash = (value) =>
  value ? `${value.slice(0, 12)}...${value.slice(-8)}` : 'Not recorded';

const formatDate = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString();
};

const messageOf = (error) =>
  error?.message || error?.error || error?.response?.data?.message || 'Something went wrong';

const ownerId = (batch) => String(batch?.currentOwner?._id || batch?.currentOwner || '');
const userIdOf = (person) => String(person?._id || person || '');

const CropSaleSettlement = () => {
  const { user } = useAuth();
  const role = user?.role;
  const canUseSettlement = ['Farmer', 'Distributor', 'Retailer', 'Admin'].includes(role);
  const canCreate = ['Farmer', 'Distributor'].includes(role);

  const [sales, setSales] = useState([]);
  const [batches, setBatches] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [config, setConfig] = useState(null);
  const [configIssue, setConfigIssue] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [disputeReasons, setDisputeReasons] = useState({});
  const [resolutionNotes, setResolutionNotes] = useState({});
  const [releaseToSeller, setReleaseToSeller] = useState({});
  const [linkLoanIds, setLinkLoanIds] = useState({});
  const [form, setForm] = useState({
    saleId: '',
    batchId: '',
    buyerId: '',
    quantity: '',
    unitPrice: '',
    amountEth: '0.01',
  });

  const contractAddress = config?.address || envAddress;
  const contractChainId = String(config?.chainId || envChainId || '');
  const contractAbi = useMemo(
    () => (config?.abi?.length ? config.abi : SettlementArtifact.abi || []),
    [config]
  );

  const loadData = useCallback(async () => {
    if (!canUseSettlement) return;
    setLoading(true);
    setError('');
    try {
      const [salesResult, configResult] = await Promise.allSettled([
        cropSaleSettlementAPI.listSales({ limit: 100 }),
        cropSaleSettlementAPI.getConfig(),
      ]);

      if (salesResult.status === 'fulfilled') {
        setSales(salesResult.value.data?.sales || []);
      } else {
        throw salesResult.reason;
      }

      if (configResult.status === 'fulfilled') {
        setConfig(configResult.value.data || null);
        setConfigIssue('');
      } else {
        setConfig(null);
        setConfigIssue(messageOf(configResult.reason));
      }

      if (canCreate) {
        const [batchRes, participantRes] = await Promise.all([
          supplyChainAPI.listBatches(),
          supplyChainAPI.getParticipants(role === 'Farmer' ? 'Distributor' : 'Retailer'),
        ]);
        const ownedBatches = (batchRes.data.batches || []).filter(
          (batch) => ownerId(batch) === String(user?._id)
        );
        setBatches(ownedBatches);
        setParticipants(participantRes.data.participants || []);
        setForm((current) => ({
          ...current,
          saleId: current.saleId || `CROP-${Date.now()}`,
          batchId: current.batchId || ownedBatches[0]?.batchId || '',
          buyerId: current.buyerId || participantRes.data.participants?.[0]?._id || '',
        }));
      }
    } catch (loadError) {
      setError(messageOf(loadError));
    } finally {
      setLoading(false);
    }
  }, [canCreate, canUseSettlement, role, user?._id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const result = { total: sales.length, escrow: 0, released: 0, disputed: 0 };
    sales.forEach((sale) => {
      if (sale.status === 'Locked') result.escrow += Number(sale.amountEth || 0);
      if (sale.status === 'Released') result.released += Number(sale.amountEth || 0);
      if (sale.status === 'Disputed') result.disputed += 1;
    });
    return result;
  }, [sales]);

  const settlementContract = useCallback(async () => {
    if (!window.ethereum) throw new Error('MetaMask is required to sign settlement transactions');
    if (!contractAddress || !contractAbi.length) {
      throw new Error('Crop sale settlement contract is not configured');
    }

    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    await browserProvider.send('eth_requestAccounts', []);
    const network = await browserProvider.getNetwork();
    if (contractChainId && network.chainId.toString() !== contractChainId) {
      throw new Error(`Wrong network. Switch MetaMask to chain ${contractChainId}`);
    }

    const signer = await browserProvider.getSigner();
    const signerAddress = (await signer.getAddress()).toLowerCase();
    if (user?.walletAddress && signerAddress !== user.walletAddress.toLowerCase()) {
      throw new Error(
        `Connected wallet ${shortAddress(signerAddress)} does not match your registered wallet ${shortAddress(user.walletAddress)}`
      );
    }

    return new ethers.Contract(contractAddress, contractAbi, signer);
  }, [contractAbi, contractAddress, contractChainId, user?.walletAddress]);

  const selectedBatch = useMemo(
    () => batches.find((batch) => batch.batchId === form.batchId),
    [batches, form.batchId]
  );

  const createSale = async (event) => {
    event.preventDefault();
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const buyer = participants.find((participant) => participant._id === form.buyerId);
      const saleId = form.saleId.trim();
      const quantity = Number(form.quantity);
      const unitPrice = Number(form.unitPrice);

      if (!saleId) throw new Error('Sale ID is required');
      if (!selectedBatch) throw new Error('Select one of your crop batches');
      if (!buyer?.walletAddress) throw new Error('Select a registered buyer with a wallet');
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new Error('Quantity must be a positive whole number');
      }
      if (!(unitPrice > 0)) throw new Error('Unit price must be greater than zero');

      const amountWei = ethers.parseEther(form.amountEth || '0').toString();
      if (amountWei === '0') throw new Error('Test ETH amount must be greater than zero');

      const contract = await settlementContract();
      const transaction = await contract.createSale(
        saleId,
        selectedBatch.batchId,
        buyer.walletAddress,
        quantity,
        amountWei
      );
      setNotice(`Crop sale transaction submitted: ${shortHash(transaction.hash)}`);
      await transaction.wait();

      const response = await cropSaleSettlementAPI.createSale({
        saleId,
        batchId: selectedBatch.batchId,
        buyerId: buyer._id,
        quantity,
        unitPrice,
        amountWei,
        txHash: transaction.hash,
      });

      setNotice(response.message || 'Crop sale settlement created');
      setForm({
        saleId: `CROP-${Date.now()}`,
        batchId: '',
        buyerId: participants[0]?._id || '',
        quantity: '',
        unitPrice: '',
        amountEth: '0.01',
      });
      await loadData();
    } catch (createError) {
      setError(messageOf(createError));
    } finally {
      setBusy('');
    }
  };

  const runAction = async (sale, action) => {
    const key = `${action}:${sale.saleId}`;
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const contract = await settlementContract();
      let transaction;
      let payload = {};

      if (action === 'link-loan') {
        const loanId = String(linkLoanIds[sale.saleId] || '').trim();
        if (!loanId) throw new Error('Enter the loan id to link');
        transaction = await contract.linkLoanToSale(sale.saleId, loanId);
        payload = { loanId };
      } else if (action === 'lock') {
        transaction = await contract.lockPayment(sale.saleId, { value: sale.amountWei });
      } else if (action === 'release') {
        transaction = await contract.releasePayment(sale.saleId);
      } else if (action === 'cancel') {
        transaction = await contract.cancelSale(sale.saleId);
      } else if (action === 'dispute') {
        const reason = disputeReasons[sale.saleId] || 'Quality or quantity mismatch';
        transaction = await contract.raiseDispute(sale.saleId, reason);
        payload = { reason };
      } else if (action === 'resolve') {
        const release = Boolean(releaseToSeller[sale.saleId]);
        const notes = resolutionNotes[sale.saleId] || 'Admin dispute resolution';
        transaction = await contract.resolveDispute(sale.saleId, release, notes);
        payload = { releaseToSeller: release, notes };
      } else if (action === 'refund') {
        transaction = await contract.refundBuyer(sale.saleId);
      } else {
        throw new Error('Unsupported settlement action');
      }

      setNotice(`Transaction submitted: ${shortHash(transaction.hash)}`);
      await transaction.wait();

      const apiAction = {
        'link-loan': cropSaleSettlementAPI.confirmLinkLoan,
        lock: cropSaleSettlementAPI.confirmLock,
        release: cropSaleSettlementAPI.confirmRelease,
        cancel: cropSaleSettlementAPI.confirmCancel,
        dispute: cropSaleSettlementAPI.confirmDispute,
        resolve: cropSaleSettlementAPI.confirmResolve,
        refund: cropSaleSettlementAPI.confirmRefund,
      }[action];

      const response = await apiAction(sale.saleId, {
        ...payload,
        txHash: transaction.hash,
      });

      setNotice(response.message || 'Crop sale settlement updated');
      await loadData();
    } catch (actionError) {
      setError(messageOf(actionError));
    } finally {
      setBusy('');
    }
  };

  const isParticipant = (sale) =>
    userIdOf(sale.seller) === String(user?._id) || userIdOf(sale.buyer) === String(user?._id);

  const isBuyer = (sale) => userIdOf(sale.buyer) === String(user?._id);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <Link
              to="/supply-chain"
              className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:text-emerald-800"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to supply chain
            </Link>
            <h1 className="mt-2 text-3xl font-bold text-gray-900">Crop Sale Settlement</h1>
            <p className="mt-1 text-sm text-gray-600">
              Verified escrow for farmer-to-distributor and distributor-to-retailer crop sales.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {!canUseSettlement && (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Crop sale settlement is available to farmers, distributors, retailers, and admins.
          </div>
        )}

        {canUseSettlement && (
          <>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Sales</p>
                <p className="mt-2 text-2xl font-bold text-gray-900">{totals.total}</p>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">In escrow</p>
                <p className="mt-2 text-2xl font-bold text-amber-700">{totals.escrow.toFixed(4)} ETH</p>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Released</p>
                <p className="mt-2 text-2xl font-bold text-emerald-700">{totals.released.toFixed(4)} ETH</p>
              </div>
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Disputed</p>
                <p className="mt-2 text-2xl font-bold text-rose-700">{totals.disputed}</p>
              </div>
            </div>

            {configIssue && (
              <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">Settlement contract is not configured yet.</p>
                <p className="mt-1">{configIssue}</p>
                <p className="mt-1">Deploy CropSaleSettlement before signing settlement actions.</p>
              </div>
            )}

            {config && (
              <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                <ShieldCheck className="w-4 h-4" />
                <span className="font-semibold">Verified contract</span>
                <span className="font-mono text-xs">{contractAddress}</span>
                <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold">Chain {contractChainId}</span>
              </div>
            )}

            {error && (
              <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                {error}
              </div>
            )}
            {notice && (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                {notice}
              </div>
            )}

            {canCreate && (
              <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2">
                  <Sprout className="w-5 h-5 text-emerald-600" />
                  <h2 className="text-lg font-semibold text-gray-900">Create crop sale</h2>
                </div>
                <p className="mt-1 text-sm text-gray-600">
                  The seller signs the sale on-chain. The buyer then locks the exact test-ETH amount.
                </p>

                <form onSubmit={createSale} className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  <label className="text-sm font-medium text-gray-700">
                    Sale ID
                    <input
                      value={form.saleId}
                      onChange={(event) => setForm({ ...form, saleId: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm"
                      required
                    />
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    Batch
                    <select
                      value={form.batchId}
                      onChange={(event) => setForm({ ...form, batchId: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      required
                    >
                      <option value="">Select an owned batch</option>
                      {batches.map((batch) => (
                        <option key={batch.batchId} value={batch.batchId}>
                          {batch.batchId} - {batch.productName} ({batch.quantity} {batch.unit})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    Buyer
                    <select
                      value={form.buyerId}
                      onChange={(event) => setForm({ ...form, buyerId: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      required
                    >
                      <option value="">Select a buyer</option>
                      {participants.map((participant) => (
                        <option key={participant._id} value={participant._id}>
                          {participant.name} - {shortAddress(participant.walletAddress)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    Quantity
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.quantity}
                      onChange={(event) => setForm({ ...form, quantity: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      required
                    />
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    Unit price (INR)
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={form.unitPrice}
                      onChange={(event) => setForm({ ...form, unitPrice: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      required
                    />
                  </label>
                  <label className="text-sm font-medium text-gray-700">
                    Escrow amount (test ETH)
                    <input
                      type="number"
                      min="0.000000000000000001"
                      step="any"
                      value={form.amountEth}
                      onChange={(event) => setForm({ ...form, amountEth: event.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      required
                    />
                  </label>

                  <div className="md:col-span-2 lg:col-span-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-gray-500">
                      Sale amount and buyer wallet are verified against the on-chain SaleCreated event.
                    </p>
                    <button
                      type="submit"
                      disabled={busy === 'create' || !contractAddress}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {busy === 'create' ? <Loader2 className="w-4 h-4 animate-spin" /> : <BadgeCheck className="w-4 h-4" />}
                      Sign and create sale
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="mt-8">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-semibold text-gray-900">Settlement records</h2>
                <span className="text-sm text-gray-500">{sales.length} record(s)</span>
              </div>

              {loading && sales.length === 0 ? (
                <div className="mt-4 rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-600">
                  <Loader2 className="mx-auto w-6 h-6 animate-spin" />
                  <p className="mt-2 text-sm">Loading crop sale settlements...</p>
                </div>
              ) : sales.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
                  <Coins className="mx-auto w-8 h-8 text-gray-400" />
                  <p className="mt-2 font-semibold text-gray-800">No crop sale settlements yet</p>
                  <p className="mt-1 text-sm text-gray-600">
                    Create a sale to start the verified escrow lifecycle.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {sales.map((sale) => {
                    const linkBusy = busy === `link-loan:${sale.saleId}`;
                    const lockBusy = busy === `lock:${sale.saleId}`;
                    const releaseBusy = busy === `release:${sale.saleId}`;
                    const cancelBusy = busy === `cancel:${sale.saleId}`;
                    const disputeBusy = busy === `dispute:${sale.saleId}`;
                    const resolveBusy = busy === `resolve:${sale.saleId}`;
                    const refundBusy = busy === `refund:${sale.saleId}`;

                    return (
                      <article
                        key={sale.saleId}
                        className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-mono text-sm font-bold text-gray-900">{sale.saleId}</h3>
                              <span
                                className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                                  statusStyles[sale.status] || statusStyles.Cancelled
                                }`}
                              >
                                {sale.status}
                              </span>
                              {sale.isMock === false && (
                                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                                  On-chain verified
                                </span>
                              )}
                            </div>
                            <p className="mt-2 text-sm text-gray-700">
                              {sale.batch?.productName || sale.batchId} - {sale.quantity} {sale.unit} -{' '}
                              {Number(sale.grossAmountPaise || 0) / 100} INR
                            </p>
                            <div className="mt-2 grid gap-1 text-xs text-gray-600 sm:grid-cols-2">
                              <span>Seller: {sale.seller?.name || shortAddress(sale.sellerWallet)} ({sale.seller?.role || 'Seller'})</span>
                              <span>Buyer: {sale.buyer?.name || shortAddress(sale.buyerWallet)} ({sale.buyer?.role || 'Buyer'})</span>
                              <span>Escrow: {sale.amountEth} ETH</span>
                              <span>Created: {formatDate(sale.createdAt)}</span>
                            </div>
                          </div>

                          <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600 lg:min-w-[260px]">
                            <p className="font-semibold text-gray-800">Last verified transaction</p>
                            <p className="mt-1 font-mono">{shortHash(sale.chain?.releaseTxHash || sale.chain?.lockTxHash || sale.chain?.createTxHash)}</p>
                            <p className="mt-1">Block {sale.chain?.blockNumber || 'not recorded'}</p>
                            {explorerBase && (sale.chain?.releaseTxHash || sale.chain?.lockTxHash || sale.chain?.createTxHash) && (
                              <a
                                href={`${explorerBase}${sale.chain.releaseTxHash || sale.chain.lockTxHash || sale.chain.createTxHash}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 inline-block font-semibold text-emerald-700 hover:text-emerald-800"
                              >
                                View transaction
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          {['Created', 'Locked'].includes(sale.status) &&
                            role === 'Farmer' &&
                            userIdOf(sale.seller) === String(user?._id) &&
                            !sale.repayment?.loanId && (
                              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                                <input
                                  value={linkLoanIds[sale.saleId] || ''}
                                  onChange={(event) =>
                                    setLinkLoanIds({
                                      ...linkLoanIds,
                                      [sale.saleId]: event.target.value,
                                    })
                                  }
                                  placeholder="Loan id (LN-...)"
                                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                                />
                                <button
                                  type="button"
                                  onClick={() => runAction(sale, 'link-loan')}
                                  disabled={Boolean(busy)}
                                  className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                                >
                                  {linkBusy ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Link2 className="w-4 h-4" />
                                  )}
                                  Link loan
                                </button>
                              </div>
                            )}
                          {sale.status === 'Created' && isBuyer(sale) && (
                            <button
                              type="button"
                              onClick={() => runAction(sale, 'lock')}
                              disabled={Boolean(busy)}
                              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                            >
                              {lockBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                              Lock payment
                            </button>
                          )}
                          {sale.status === 'Locked' && isBuyer(sale) && (
                            <button
                              type="button"
                              onClick={() => runAction(sale, 'release')}
                              disabled={Boolean(busy)}
                              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              {releaseBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                              Release payment
                            </button>
                          )}
                          {sale.status === 'Created' && isParticipant(sale) && (
                            <button
                              type="button"
                              onClick={() => runAction(sale, 'cancel')}
                              disabled={Boolean(busy)}
                              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                            >
                              {cancelBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Undo2 className="w-4 h-4" />}
                              Cancel sale
                            </button>
                          )}
                          {sale.status === 'Locked' && isParticipant(sale) && (
                            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                              <input
                                value={disputeReasons[sale.saleId] || ''}
                                onChange={(event) =>
                                  setDisputeReasons({ ...disputeReasons, [sale.saleId]: event.target.value })
                                }
                                placeholder="Dispute reason"
                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                              />
                              <button
                                type="button"
                                onClick={() => runAction(sale, 'dispute')}
                                disabled={Boolean(busy)}
                                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                              >
                                {disputeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
                                Dispute
                              </button>
                            </div>
                          )}
                          {sale.status === 'Disputed' && role === 'Admin' && (
                            <div className="flex w-full flex-col gap-2 md:flex-row md:items-center">
                              <select
                                value={releaseToSeller[sale.saleId] ? 'release' : 'refund'}
                                onChange={(event) =>
                                  setReleaseToSeller({
                                    ...releaseToSeller,
                                    [sale.saleId]: event.target.value === 'release',
                                  })
                                }
                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                              >
                                <option value="release">Release to seller</option>
                                <option value="refund">Refund buyer</option>
                              </select>
                              <input
                                value={resolutionNotes[sale.saleId] || ''}
                                onChange={(event) =>
                                  setResolutionNotes({ ...resolutionNotes, [sale.saleId]: event.target.value })
                                }
                                placeholder="Resolution notes"
                                className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                              />
                              <button
                                type="button"
                                onClick={() => runAction(sale, 'resolve')}
                                disabled={Boolean(busy)}
                                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                              >
                                {resolveBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                                Resolve dispute
                              </button>
                            </div>
                          )}
                          {['Locked', 'Disputed'].includes(sale.status) && role === 'Admin' && (
                            <button
                              type="button"
                              onClick={() => runAction(sale, 'refund')}
                              disabled={Boolean(busy)}
                              className="inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                            >
                              {refundBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
                              Refund buyer
                            </button>
                          )}
                        </div>

                        <div className="mt-4 grid gap-2 text-xs text-gray-600 sm:grid-cols-3">
                          <span className="inline-flex items-center gap-1">
                            <Clock3 className="w-3.5 h-3.5" />
                            Locked: {formatDate(sale.payment?.lockedAt)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <PackageCheck className="w-3.5 h-3.5" />
                            Released: {formatDate(sale.payment?.releasedAt)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5" />
                            Farmer remainder: {sale.repayment?.farmerRemainderWei || '0'} wei
                          </span>
                          {sale.repayment?.loanId && (
                            <>
                              <span>
                                Linked loan: {sale.repayment.loanId}
                                {Number(sale.repayment.autoRepaymentBps || 0) > 0
                                  ? ` (${(sale.repayment.autoRepaymentBps / 100).toFixed(2)}%)`
                                  : ''}
                              </span>
                              <span>
                                Auto repayment: {sale.repayment.amountWei || '0'} wei
                                {sale.repayment.status
                                  ? ` (${sale.repayment.status})`
                                  : ''}
                              </span>
                              <span>
                                Loan outstanding after sale:{' '}
                                {sale.repayment.remainingOutstandingWei || '0'} paise
                              </span>
                              {sale.repayment.syncWarning && (
                                <span className="text-amber-700">
                                  {sale.repayment.syncWarning}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
};

export default CropSaleSettlement;
