import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertCircle, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import Card from './Card';
import Button from './Button';
import { useBlockchain } from '../context/BlockchainContext';
import { orderAPI, paymentAPI } from '../services/api';
import { resolveDisputeEscrow } from '../utils/escrow';

/**
 * Administrator-only dispute resolution control.
 * Signs the owner-only on-chain `resolveDispute`, then records the decision in
 * the backend, which verifies the emitted event before updating MongoDB.
 *
 * If the on-chain transaction succeeds but the backend write fails, the exact
 * transaction hash is kept so it can be re-submitted ("Retry recording")
 * without sending a second blockchain transaction.
 */
const DisputeResolutionPanel = ({ order, onResolved, showLink = false }) => {
  const { account } = useBlockchain();

  const [resolution, setResolution] = useState('refund');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [escrowConfig, setEscrowConfig] = useState(null);
  const [pendingTx, setPendingTx] = useState(null);

  useEffect(() => {
    let mounted = true;
    paymentAPI
      .getEscrowConfig()
      .then((res) => {
        if (mounted) setEscrowConfig(res?.data || null);
      })
      .catch(() => {
        if (mounted) setEscrowConfig(null);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!order) return null;

  const contractAddress = order.escrow?.contractAddress || escrowConfig?.address || '';
  const escrowOrderId = order.escrow?.escrowOrderId || order.orderId;
  const owner = (escrowConfig?.owner || '').toLowerCase();
  const connected = (account || '').toLowerCase();
  const ownerMismatch = Boolean(owner && connected && owner !== connected);
  const releaseToSeller = resolution === 'release';

  const recordResolution = async (txHash, release) => {
    const res = await orderAPI.resolveDispute(order._id, {
      resolution: release ? 'release' : 'refund',
      txHash,
      notes,
    });
    if (!res?.success) throw new Error(res?.message || 'Failed to record dispute resolution');
    return res;
  };

  const submit = async () => {
    if (busy) return;
    setError('');
    setStatus('');

    if (!contractAddress) {
      setError('Escrow contract address is unknown for this order.');
      return;
    }
    const decision = releaseToSeller
      ? 'RELEASE the escrowed funds to the SELLER'
      : 'REFUND the escrowed funds to the BUYER';
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${decision}. This signs a blockchain transaction from your connected wallet. Proceed?`)) {
      return;
    }

    setBusy(true);
    try {
      setStatus('Waiting for wallet signature...');
      const { txHash } = await resolveDisputeEscrow({
        contractAddress,
        escrowOrderId,
        releaseToSeller,
      });

      setPendingTx({ txHash, releaseToSeller });
      setStatus('Transaction mined. Recording resolution...');
      await recordResolution(txHash, releaseToSeller);

      setPendingTx(null);
      setStatus(`Dispute resolved: ${releaseToSeller ? 'released to seller' : 'refunded to buyer'}.`);
      if (onResolved) await onResolved();
    } catch (submitError) {
      setError(String(submitError?.reason || submitError?.message || submitError));
      setStatus('');
    } finally {
      setBusy(false);
    }
  };

  const retryRecord = async () => {
    if (!pendingTx || busy) return;
    setBusy(true);
    setError('');
    try {
      setStatus('Re-recording resolution...');
      await recordResolution(pendingTx.txHash, pendingTx.releaseToSeller);
      setPendingTx(null);
      setStatus('Resolution recorded.');
      if (onResolved) await onResolved();
    } catch (retryError) {
      setError(String(retryError?.message || retryError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-lg font-bold text-gray-900 mb-2 flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-red-600" /> Resolve Dispute
      </h2>

      <div className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-800 mb-3">
        <p className="font-semibold">Buyer-reported issue</p>
        <p className="mt-1">{order.dispute?.reason || order.delivery?.disputeReason || 'No reason recorded'}</p>
        {order.dispute?.raisedAt && (
          <p className="text-xs text-red-600 mt-1">Raised: {new Date(order.dispute.raisedAt).toLocaleString()}</p>
        )}
        {(order.dispute?.evidence || order.delivery?.evidence) && (
          <p className="text-xs text-red-700 mt-1 break-all">Evidence: {order.dispute?.evidence || order.delivery?.evidence}</p>
        )}
      </div>

      {ownerMismatch && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 mb-3 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>
            The connected wallet does not match the escrow contract owner ({owner}). The
            transaction will revert unless you switch to the owner account.
          </span>
        </div>
      )}

      <div className="space-y-2 mb-3">
        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input
            type="radio"
            name={`resolution-${order._id}`}
            checked={resolution === 'refund'}
            onChange={() => setResolution('refund')}
            disabled={busy || Boolean(pendingTx)}
          />
          Refund the buyer (full escrow refund)
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input
            type="radio"
            name={`resolution-${order._id}`}
            checked={resolution === 'release'}
            onChange={() => setResolution('release')}
            disabled={busy || Boolean(pendingTx)}
          />
          Release to the seller (pay out escrow)
        </label>
      </div>

      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Optional resolution notes"
        rows={2}
        disabled={busy || Boolean(pendingTx)}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg mb-3"
      />

      <div className="flex flex-wrap items-center gap-2">
        {pendingTx ? (
          <Button variant="primary" onClick={retryRecord} disabled={busy} icon={RotateCcw}>
            Retry recording
          </Button>
        ) : (
          <Button variant="danger" onClick={submit} disabled={busy} loading={busy} icon={ShieldCheck}>
            Resolve & Sign
          </Button>
        )}
        {showLink && (
          <Link to={`/order/${order.orderId}`}>
            <Button variant="outline">View order</Button>
          </Link>
        )}
      </div>

      {status && <p className="text-sm text-emerald-700 mt-2">{status}</p>}
      {error && (
        <p className="text-sm text-red-700 mt-2 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </p>
      )}
    </Card>
  );
};

export default DisputeResolutionPanel;
