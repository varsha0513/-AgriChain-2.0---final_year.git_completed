import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Clock3,
  FileWarning,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { passportAPI } from '../../services/api';

const card = 'rounded-2xl border border-gray-100 bg-white p-5 shadow-sm';

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const StatusPill = ({ status }) => {
  const classes =
    status === 'Active' || status === 'Pending'
      ? 'bg-amber-100 text-amber-800'
      : status === 'Approved' || status === 'Resolved'
        ? 'bg-emerald-100 text-emerald-800'
        : 'bg-gray-100 text-gray-700';
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${classes}`}>{status}</span>;
};

const AdminPassport = () => {
  const [analytics, setAnalytics] = useState(null);
  const [recalls, setRecalls] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [feedbackFilter, setFeedbackFilter] = useState('Pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState({
    batchId: '',
    severity: 'High',
    reason: '',
    consumerMessage: '',
    actionTaken: '',
    internalNotes: '',
  });
  const [issuing, setIssuing] = useState(false);

  const loadAll = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [analyticsResponse, recallsResponse, feedbackResponse] = await Promise.all([
        passportAPI.getAnalytics(30),
        passportAPI.listRecalls(),
        passportAPI.listFeedback(feedbackFilter === 'All' ? {} : { status: feedbackFilter }),
      ]);
      setAnalytics(analyticsResponse.data);
      setRecalls(recallsResponse.data.recalls || []);
      setFeedback(feedbackResponse.data.feedback || []);
    } catch (loadError) {
      setError(loadError?.message || 'Admin passport data could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [feedbackFilter]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedbackFilter]);

  const dailyMax = useMemo(() => {
    const values = analytics?.scans?.daily?.map((entry) => entry.scans) || [0];
    return Math.max(1, ...values);
  }, [analytics]);

  const issueRecall = async (event) => {
    event.preventDefault();
    setIssuing(true);
    setError('');
    setNotice('');
    try {
      const response = await passportAPI.createRecall(form.batchId.trim(), {
        severity: form.severity,
        reason: form.reason,
        consumerMessage: form.consumerMessage,
        actionTaken: form.actionTaken,
        internalNotes: form.internalNotes,
      });
      setNotice(response.message || 'Recall issued.');
      setForm({
        batchId: form.batchId,
        severity: 'High',
        reason: '',
        consumerMessage: '',
        actionTaken: '',
        internalNotes: '',
      });
      await loadAll(true);
    } catch (issueError) {
      setError(issueError?.message || 'Recall could not be issued.');
    } finally {
      setIssuing(false);
    }
  };

  const updateRecall = async (recall, status) => {
    const notes = window.prompt(`Audit note for changing the recall to ${status}:`, '');
    if (notes === null) return;
    setError('');
    setNotice('');
    try {
      await passportAPI.updateRecall(recall.batchId, recall._id, { status, notes });
      setNotice(`Recall marked ${status.toLowerCase()}. The audit trail was updated.`);
      await loadAll(true);
    } catch (updateError) {
      setError(updateError?.message || 'Recall could not be updated.');
    }
  };

  const moderate = async (item, status) => {
    const notes = window.prompt(`Moderation note for ${status.toLowerCase()}:`, '');
    if (notes === null) return;
    setError('');
    setNotice('');
    try {
      await passportAPI.moderateFeedback(item._id, { status, notes });
      setNotice(`Feedback ${status.toLowerCase()}.`);
      await loadAll(true);
    } catch (moderationError) {
      setError(moderationError?.message || 'Feedback could not be moderated.');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link to="/dashboard/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 hover:text-gray-900">
              <ArrowLeft className="w-4 h-4" />
              Admin
            </Link>
            <span className="text-gray-300">/</span>
            <span className="text-sm font-bold text-emerald-900">Passport operations</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/scan" className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
              Public scan
            </Link>
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Consumer passport operations</h1>
            <p className="mt-1 text-sm text-gray-600">
              Public QR passports, aggregate scan monitoring, recalls, and moderated feedback. Blockchain records are preserved, never rewritten.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
            {notice}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center shadow-sm">
            <Loader2 className="w-8 h-8 text-emerald-700 mx-auto animate-spin" />
            <p className="mt-2 text-sm text-gray-600">Loading passport operations...</p>
          </div>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className={card}>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Scans (30d)</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{analytics?.scans?.total ?? 0}</p>
              </div>
              <div className={card}>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Unknown batches</p>
                <p className="mt-1 text-2xl font-bold text-amber-700">{analytics?.scans?.unknown ?? 0}</p>
              </div>
              <div className={card}>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Unique clients</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{analytics?.scans?.uniqueClientHashes ?? 0}</p>
              </div>
              <div className={card}>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Active recalls</p>
                <p className="mt-1 text-2xl font-bold text-red-700">{analytics?.recalls?.active ?? 0}</p>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className={`${card} lg:col-span-2`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-700" />
                    <h2 className="font-bold text-gray-900">Scan activity</h2>
                  </div>
                  <span className="text-xs text-gray-500">{analytics?.windowDays || 30} days</span>
                </div>
                <div className="mt-4 flex h-36 items-end gap-1">
                  {(analytics?.scans?.daily || []).map((entry) => (
                    <div key={entry.date} className="group relative flex-1">
                      <div
                        className="w-full rounded-t bg-emerald-500/80 hover:bg-emerald-600"
                        style={{ height: `${Math.max(3, (entry.scans / dailyMax) * 130)}px` }}
                        title={`${entry.date}: ${entry.scans} scans`}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-gray-400">
                  <span>{analytics?.scans?.daily?.[0]?.date || ''}</span>
                  <span>{analytics?.scans?.daily?.slice(-1)?.[0]?.date || ''}</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-500">Found passports</p>
                    <p className="font-bold text-gray-900">{analytics?.scans?.found ?? 0}</p>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-3">
                    <p className="text-xs text-gray-500">Approved avg rating</p>
                    <p className="flex items-center gap-1 font-bold text-gray-900">
                      <Star className="w-4 h-4 text-amber-500 fill-current" />
                      {analytics?.feedback?.approvedAverageRating ?? '-'}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-gray-500">{analytics?.privacy}</p>
              </section>

              <section className={card}>
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-red-700" />
                  <h2 className="font-bold text-gray-900">Issue a recall</h2>
                </div>
                <form onSubmit={issueRecall} className="mt-3 space-y-2.5">
                  <input
                    required
                    value={form.batchId}
                    onChange={(event) => setForm({ ...form, batchId: event.target.value })}
                    placeholder="Batch ID"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <select
                    value={form.severity}
                    onChange={(event) => setForm({ ...form, severity: event.target.value })}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                    <option>Critical</option>
                  </select>
                  <input
                    required
                    value={form.reason}
                    onChange={(event) => setForm({ ...form, reason: event.target.value })}
                    placeholder="Internal/public recall reason"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <textarea
                    required
                    rows={2}
                    value={form.consumerMessage}
                    onChange={(event) => setForm({ ...form, consumerMessage: event.target.value })}
                    placeholder="Consumer-facing warning"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <input
                    value={form.actionTaken}
                    onChange={(event) => setForm({ ...form, actionTaken: event.target.value })}
                    placeholder="Action taken (optional)"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <textarea
                    rows={2}
                    value={form.internalNotes}
                    onChange={(event) => setForm({ ...form, internalNotes: event.target.value })}
                    placeholder="Internal audit notes (optional)"
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <button
                    type="submit"
                    disabled={issuing}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-3 py-2.5 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60"
                  >
                    {issuing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileWarning className="w-4 h-4" />}
                    Publish recall
                  </button>
                </form>
              </section>
            </div>

            <section className={card}>
              <div className="flex items-center gap-2 mb-3">
                <ShieldAlert className="w-5 h-5 text-red-700" />
                <h2 className="font-bold text-gray-900">Recall register</h2>
              </div>
              {recalls.length === 0 ? (
                <p className="text-sm text-gray-500">No recalls recorded.</p>
              ) : (
                <div className="space-y-2">
                  {recalls.map((recall) => (
                    <div key={recall._id} className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={recall.status} />
                        <span className="text-xs font-bold text-red-800">{recall.severity}</span>
                        <span className="font-mono text-xs text-gray-700">{recall.batchId}</span>
                        <span className="text-xs text-gray-500">{formatDate(recall.issuedAt)}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-gray-900">{recall.reason}</p>
                      <p className="text-sm text-gray-700">{recall.consumerMessage}</p>
                      {recall.resolution && <p className="mt-1 text-xs text-gray-600">Resolution: {recall.resolution}</p>}
                      <p className="mt-1 text-[11px] text-gray-500">
                        Audit entries: {recall.auditTrail?.length || 0} · Blockchain snapshot:{' '}
                        {recall.blockchainSnapshot?.registrationTxHash ? 'captured' : 'no registration hash'}
                      </p>
                      {recall.status === 'Active' && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => updateRecall(recall, 'Resolved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRecall(recall, 'Cancelled')}
                            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-emerald-700" />
                  <h2 className="font-bold text-gray-900">Feedback moderation</h2>
                </div>
                <select
                  value={feedbackFilter}
                  onChange={(event) => setFeedbackFilter(event.target.value)}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option>Pending</option>
                  <option>Approved</option>
                  <option>Rejected</option>
                  <option>All</option>
                </select>
              </div>

              {feedback.length === 0 ? (
                <p className="text-sm text-gray-500">No feedback in this status.</p>
              ) : (
                <div className="space-y-2">
                  {feedback.map((item) => (
                    <div key={item._id} className="rounded-xl border border-gray-100 bg-gray-50/70 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={item.status} />
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-700">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          {item.rating}/5
                        </span>
                        <span className="font-mono text-xs text-gray-700">{item.batchId}</span>
                        <span className="text-xs text-gray-500">{formatDate(item.createdAt)}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.verifiedPurchase ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
                          {item.verifiedPurchase ? 'Verified purchase' : 'Unverified / anonymous'}
                        </span>
                      </div>
                      {item.comment && <p className="mt-2 text-sm text-gray-800">{item.comment}</p>}
                      <p className="mt-1 text-[11px] text-gray-500">
                        Issue: {item.issueType} · Freshness: {item.freshnessRating || '-'} · Packaging: {item.packagingRating || '-'}
                      </p>
                      {item.status !== 'Approved' && (
                        <button
                          type="button"
                          onClick={() => moderate(item, 'Approved')}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve
                        </button>
                      )}
                      {item.status !== 'Rejected' && (
                        <button
                          type="button"
                          onClick={() => moderate(item, 'Rejected')}
                          className="mt-2 ml-2 inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-start gap-2">
                <Clock3 className="w-4 h-4 text-slate-600 mt-0.5 flex-shrink-0" />
                <p className="text-xs text-slate-600">
                  Scan analytics are aggregate-only and omit consumer identities, raw IP addresses, precise locations, and
                  client hashes. Recalls never modify the underlying blockchain record.
                </p>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export default AdminPassport;
