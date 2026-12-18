import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  CircleDollarSign,
  Link2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { financeLoanAPI } from '../../services/financeApi';
import {
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  ProgressBar,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import {
  formatDate,
  formatDateTime,
  formatPaise,
  humanize,
  loanStatusLabel,
  shortAddress,
} from '../../utils/financeFormat';
import { useAuth } from '../../context/AuthContext';
import { useBlockchain } from '../../context/BlockchainContext';
import {
  acceptLoanAndAuthorizeAutoRepaymentTransaction,
  acceptLoanTransaction,
  fundLoanTransaction,
  isMicroloanConfigured,
  repayLoanTransaction,
} from '../../services/microloanContract';

const preFunding = ['AwaitingOnChain', 'OfferedOnChain', 'AcceptedOnChain', 'Funded'];

const FinanceLoanDetail = () => {
  const { loanId } = useParams();
  const { user } = useAuth();
  const { account, connected, connectWallet } = useBlockchain();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [busy, setBusy] = useState('');
  const [repayRupees, setRepayRupees] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeLoanAPI.get(loanId);
      setData(payload.data);
    } catch (requestError) {
      setError(requestError.message || 'Could not load this loan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [loanId]);

  const run = async (key, task) => {
    setBusy(key);
    setActionError('');
    setActionNote('');
    try {
      const message = await task();
      if (message) setActionNote(message);
      await load();
    } catch (requestError) {
      setActionError(requestError.message || 'Action failed');
    } finally {
      setBusy('');
    }
  };

  if (loading) return <LoadingBlock label="Loading loan and chain state..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return null;

  const { loan, installments = [], repayments = [], transactions = [] } = data;
  const isFarmer = user?.role === 'Farmer';
  const outstanding =
    Number(loan.balance?.principalOutstandingPaise || 0) +
    Number(loan.balance?.interestOutstandingPaise || 0);
  const repaid = Number(loan.balance?.totalRepaidPaise || 0);
  const total = Number(loan.totalRepaymentPaise || 0);
  const progress = total > 0 ? Math.min(100, (repaid / total) * 100) : 0;
  const configured = isMicroloanConfigured();
  const connectedForRole =
    connected &&
    account &&
    user?.walletAddress &&
    String(account).toLowerCase() === String(user.walletAddress).toLowerCase();

  const withWallet = async (task) => {
    if (!configured) {
      throw new Error('Microloan is not deployed yet. Complete local deployment first.');
    }
    if (!connected) {
      await connectWallet();
      throw new Error('Wallet connected. Confirm the account and try again.');
    }
    if (!connectedForRole) {
      throw new Error(
        `Connect the wallet linked to your account (${shortAddress(user?.walletAddress)}).`
      );
    }
    return task();
  };

  const createOnChain = () =>
    run('create', async () => {
      await financeLoanAPI.createOnChain(loan._id);
      return 'Loan created on-chain. Waiting for the farmer to accept from their wallet.';
    });

  const acceptOnChain = () =>
    run('accept', () =>
      withWallet(async () => {
        const txHash =
          Number(loan.autoRepayment?.bps || 0) > 0
            ? await acceptLoanAndAuthorizeAutoRepaymentTransaction(loan.loanId)
            : await acceptLoanTransaction(loan.loanId);
        await financeLoanAPI.acceptOnChain(loan._id, txHash);
        return Number(loan.autoRepayment?.bps || 0) > 0
          ? 'Loan accepted and automatic crop-sale repayment authorized on-chain.'
          : 'Loan accepted on-chain.';
      })
    );

  const fundOnChain = () =>
    run('fund', () =>
      withWallet(async () => {
        const txHash = await fundLoanTransaction(loan.loanId, loan.principalPaise);
        await financeLoanAPI.fundOnChain(loan._id, txHash);
        return 'Principal funded into the Microloan contract.';
      })
    );

  const disburseOnChain = () =>
    run('disburse', async () => {
      await financeLoanAPI.disburseOnChain(loan._id);
      return 'Principal disbursed to the farmer wallet.';
    });

  const repay = () =>
    run('repay', () =>
      withWallet(async () => {
        const amountPaise = Math.round(Number(repayRupees) * 100);
        if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
          throw new Error('Enter a valid repayment amount in INR');
        }
        const txHash = await repayLoanTransaction(loan.loanId, amountPaise);
        await financeLoanAPI.repayOnChain(loan._id, txHash);
        setRepayRupees('');
        return 'Repayment recorded on-chain and applied to installments.';
      })
    );

  const cancel = () =>
    run('cancel', async () => {
      await financeLoanAPI.cancel(loan._id, 'Cancelled from finance portal');
      return 'Loan cancelled before funding.';
    });

  return (
    <div>
      <Link
        to={isFarmer ? '/finance/farmer/loans' : '/finance/loans'}
        className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800 mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> Back to loan book
      </Link>

      <PageHeader
        eyebrow={`Loan ${loan.loanId}`}
        title={isFarmer ? 'Your loan agreement' : `${loan.farmer?.name}'s facility`}
        description={`${formatPaise(loan.principalPaise)} · ${loan.durationMonths} months · ${humanize(
          loan.repaymentFrequency
        )} · ${humanize(loan.interestMethod)} interest`}
        action={<StatusBadge status={loanStatusLabel(loan.status)} />}
      />

      {actionError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {actionError}
        </div>
      )}
      {actionNote && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {actionNote}
        </div>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Principal"
          value={formatPaise(loan.principalPaise)}
          hint={`Total repayable ${formatPaise(loan.totalRepaymentPaise)}`}
          icon={CircleDollarSign}
          tone="slate"
        />
        <StatCard
          label="Outstanding"
          value={formatPaise(outstanding)}
          hint={`${formatPaise(repaid)} repaid`}
          icon={Wallet}
          tone="emerald"
        />
        <StatCard
          label="Next due"
          value={formatDate(loan.balance?.nextDueDate)}
          hint={`${installments.filter((item) => item.status === 'Paid').length}/${installments.length} installments paid`}
          icon={CheckCircle2}
          tone="sky"
        />
        <StatCard
          label="On-chain state"
          value={loan.chain?.onChainStatusLabel || humanize(loan.status)}
          hint={loan.chain?.createTxHash ? shortAddress(loan.chain.createTxHash) : 'Not yet on-chain'}
          icon={Link2}
          tone="amber"
        />
      </div>

      <div className="grid xl:grid-cols-3 gap-4 mt-4">
        <SectionCard title="Repayment progress" className="xl:col-span-2">
          <div className="p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-500">Total repaid</span>
              <span className="font-semibold text-slate-900">
                {formatPaise(repaid)} of {formatPaise(total)}
              </span>
            </div>
            <div className="mt-3">
              <ProgressBar value={progress} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 text-sm">
              <div>
                <p className="text-xs text-slate-500">Principal outstanding</p>
                <p className="font-semibold">{formatPaise(loan.balance?.principalOutstandingPaise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Interest outstanding</p>
                <p className="font-semibold">{formatPaise(loan.balance?.interestOutstandingPaise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Principal repaid</p>
                <p className="font-semibold">{formatPaise(loan.balance?.principalRepaidPaise)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Interest paid</p>
                <p className="font-semibold">{formatPaise(loan.balance?.interestPaidPaise)}</p>
              </div>
            </div>
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <p className="font-semibold text-slate-800">Automatic crop-sale repayment</p>
              <p className="text-slate-600 mt-1">
                {Number(loan.autoRepayment?.bps || 0) > 0
                  ? `${(Number(loan.autoRepayment.bps) / 100).toFixed(2)}% of each linked farmer crop sale is applied automatically.`
                  : 'Not enabled for this loan. Repayments are made manually from the farmer wallet.'}
              </p>
              {Number(loan.autoRepayment?.bps || 0) > 0 && (
                <p
                  className={`text-xs mt-1 font-semibold ${
                    loan.autoRepayment?.authorized ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {loan.autoRepayment?.authorized
                    ? `Authorized on-chain${
                        loan.autoRepayment?.authorizedTxHash
                          ? ` (${shortAddress(loan.autoRepayment.authorizedTxHash)})`
                          : ''
                      }`
                    : 'Authorization pending from the farmer wallet'}
                </p>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Chain actions">
          <div className="p-5 space-y-3">
            {!configured && (
              <p className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Microloan is not deployed. Chain controls are disabled until local deployment.
              </p>
            )}
            {!isFarmer && loan.status === 'AwaitingOnChain' && (
              <button
                onClick={createOnChain}
                disabled={Boolean(busy) || !configured}
                className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy === 'create' ? 'Creating on-chain...' : 'Record loan on-chain'}
              </button>
            )}
            {isFarmer && loan.status === 'OfferedOnChain' && (
              <button
                onClick={acceptOnChain}
                disabled={Boolean(busy) || !configured}
                className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy === 'accept'
                  ? 'Accepting...'
                  : Number(loan.autoRepayment?.bps || 0) > 0
                    ? 'Accept & authorize auto repayment'
                    : 'Accept terms on-chain'}
              </button>
            )}
            {!isFarmer && loan.status === 'AcceptedOnChain' && (
              <button
                onClick={fundOnChain}
                disabled={Boolean(busy) || !configured}
                className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy === 'fund'
                  ? 'Funding...'
                  : `Fund ${formatPaise(loan.principalPaise)} principal`}
              </button>
            )}
            {!isFarmer && loan.status === 'Funded' && (
              <button
                onClick={disburseOnChain}
                disabled={Boolean(busy) || !configured}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy === 'disburse' ? 'Disbursing...' : 'Disburse to farmer wallet'}
              </button>
            )}
            {isFarmer && loan.status === 'Active' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Repayment amount (INR)
                </label>
                <input
                  type="number"
                  min="1"
                  value={repayRupees}
                  onChange={(event) => setRepayRupees(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  placeholder={String(Math.round(outstanding / 100))}
                />
                <button
                  onClick={repay}
                  disabled={Boolean(busy) || !configured || !repayRupees}
                  className="mt-2 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {busy === 'repay' ? 'Recording repayment...' : 'Repay from wallet'}
                </button>
              </div>
            )}
            {preFunding.includes(loan.status) && !isFarmer && (
              <button
                onClick={cancel}
                disabled={Boolean(busy)}
                className="w-full rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
              >
                {busy === 'cancel' ? 'Cancelling...' : 'Cancel before funding'}
              </button>
            )}
            {!preFunding.includes(loan.status) && loan.status !== 'Active' && (
              <p className="text-sm text-slate-500">No chain action required at this stage.</p>
            )}
            <button
              onClick={connectWallet}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Wallet className="w-4 h-4" />
              {connected ? shortAddress(account) : 'Connect wallet'}
            </button>
            <p className="text-xs text-slate-500">
              Connected account must match your linked account{' '}
              {shortAddress(user?.walletAddress)}.
            </p>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Installment schedule"
        description="Installments are derived deterministically from the accepted offer terms."
        className="mt-4"
      >
        {installments.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No installments generated yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">#</th>
                  <th className="text-left px-5 py-3 font-medium">Due date</th>
                  <th className="text-right px-5 py-3 font-medium">Principal</th>
                  <th className="text-right px-5 py-3 font-medium">Interest</th>
                  <th className="text-right px-5 py-3 font-medium">Amount</th>
                  <th className="text-right px-5 py-3 font-medium">Paid</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {installments.map((installment) => (
                  <tr key={installment._id}>
                    <td className="px-5 py-3 text-slate-500">{installment.installmentNumber}</td>
                    <td className="px-5 py-3">{formatDate(installment.dueDate)}</td>
                    <td className="px-5 py-3 text-right">{formatPaise(installment.principalPaise)}</td>
                    <td className="px-5 py-3 text-right">{formatPaise(installment.interestPaise)}</td>
                    <td className="px-5 py-3 text-right font-medium">
                      {formatPaise(installment.amountPaise)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {formatPaise(installment.paidAmountPaise || 0)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={installment.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Repayment ledger"
        description="Verified manual and automatic crop-sale repayments."
        className="mt-4"
      >
        {repayments.length === 0 ? (
          <div className="p-5 text-sm text-slate-500">No verified repayments recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Date</th>
                  <th className="text-left px-5 py-3 font-medium">Source</th>
                  <th className="text-left px-5 py-3 font-medium">Crop sale</th>
                  <th className="text-right px-5 py-3 font-medium">Principal</th>
                  <th className="text-right px-5 py-3 font-medium">Interest</th>
                  <th className="text-right px-5 py-3 font-medium">Amount</th>
                  <th className="text-left px-5 py-3 font-medium">Transaction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {repayments.map((repayment) => (
                  <tr key={repayment._id}>
                    <td className="px-5 py-3">{formatDate(repayment.paidAt)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={repayment.source} />
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-500">
                      {repayment.saleId || 'Manual'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {formatPaise(repayment.principalPortionPaise)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {formatPaise(repayment.interestPortionPaise)}
                    </td>
                    <td className="px-5 py-3 text-right font-medium">
                      {formatPaise(repayment.amountPaise)}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-400">
                      {shortAddress(repayment.txHash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <div className="grid xl:grid-cols-2 gap-4 mt-4">
        <SectionCard title="Loan timeline">
          <div className="p-5">
            <ol className="space-y-4">
              {(loan.timeline || []).map((item, index) => (
                <li key={`${item.action}-${index}`} className="flex gap-3">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{humanize(item.action)}</p>
                    <p className="text-xs text-slate-500">{formatDateTime(item.at)}</p>
                    {item.notes && <p className="text-xs text-slate-500 mt-1">{item.notes}</p>}
                    {item.txHash && (
                      <p className="text-xs font-mono text-slate-400 mt-1">
                        {shortAddress(item.txHash)}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </SectionCard>

        <SectionCard title="Verified blockchain transactions">
          {transactions.length === 0 ? (
            <div className="p-5 text-sm text-slate-500">No verified finance transactions yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {transactions.map((transaction) => (
                <div key={transaction._id} className="px-5 py-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      {humanize(transaction.action || 'Loan transaction')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(transaction.createdAt)} · Block {transaction.blockNumber ?? '—'}
                    </p>
                    <p className="text-xs font-mono text-slate-400 mt-1">
                      {shortAddress(transaction.txHash)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={transaction.status} />
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
};

export default FinanceLoanDetail;
