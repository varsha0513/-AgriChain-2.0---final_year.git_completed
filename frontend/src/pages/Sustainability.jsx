import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Factory,
  Gauge,
  Leaf,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { sustainabilityAPI } from '../services/api';
import EcoSummary from './Passport/EcoSummary';

const messageOf = (error) =>
  error?.message || error?.error || error?.response?.data?.message || 'Something went wrong';

const formatNumber = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return '-';
  return number.toLocaleString('en-IN', { maximumFractionDigits: 3 });
};

const formatDate = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const Toast = ({ error, message }) => {
  if (!error && !message) return null;
  return (
    <div
      className={`rounded-xl border p-3 text-sm flex items-start gap-2 ${
        error ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      {error ? <AlertTriangle className="w-4 h-4 mt-0.5" /> : <CheckCircle2 className="w-4 h-4 mt-0.5" />}
      <span>{error || message}</span>
    </div>
  );
};

const Sustainability = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const canManage = ['Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'].includes(user?.role);

  const [methodology, setMethodology] = useState(null);
  const [batchIdInput, setBatchIdInput] = useState('');
  const [batchId, setBatchId] = useState('');
  const [tab, setTab] = useState('records');

  const [activeFactors, setActiveFactors] = useState([]);
  const [allFactors, setAllFactors] = useState([]);
  const [records, setRecords] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [publicSummary, setPublicSummary] = useState(null);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [assessmentStatus, setAssessmentStatus] = useState('final');

  const [recordForm, setRecordForm] = useState({
    category: 'energy',
    stage: 'other',
    factorKey: '',
    quantity: '',
    unit: '',
    distanceKm: '',
    weightKg: '',
    dataOrigin: 'self-reported',
    occurredAt: '',
    location: '',
    notes: '',
    ipfsHash: '',
    documentHash: '',
  });

  const [factorForm, setFactorForm] = useState({
    key: '',
    category: 'transport',
    label: '',
    factorValueKgCo2ePerUnit: '',
    activityUnit: '',
    source: '',
    sourceUrl: '',
    region: '',
    verification: 'placeholder-needs-review',
    notes: '',
  });

  const flash = (errorText, messageText) => {
    setError(errorText || '');
    setMessage(messageText || '');
  };

  const loadMethodology = useCallback(async () => {
    try {
      const response = await sustainabilityAPI.getMethodology();
      setMethodology(response.data.methodology);
    } catch (loadError) {
      flash(messageOf(loadError));
    }
  }, []);

  const loadFactors = useCallback(async () => {
    try {
      const response = await sustainabilityAPI.listActiveFactors();
      setActiveFactors(response.data.factors || []);
    } catch (loadError) {
      flash(messageOf(loadError));
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [factorResponse, analyticsResponse] = await Promise.all([
        sustainabilityAPI.listEmissionFactors(),
        sustainabilityAPI.getAnalytics(30),
      ]);
      setAllFactors(factorResponse.data.factors || []);
      setAnalytics(analyticsResponse.data);
    } catch (loadError) {
      flash(messageOf(loadError));
    }
  }, [isAdmin]);

  useEffect(() => {
    loadMethodology();
    loadFactors();
    loadAdminData();
  }, [loadMethodology, loadFactors, loadAdminData]);

  const loadBatch = useCallback(async (id) => {
    if (!id) return;
    setLoading(true);
    flash();
    try {
      const [recordResponse, assessmentResponse, publicResponse] = await Promise.all([
        sustainabilityAPI.listRecords(id),
        sustainabilityAPI.listAssessments(id),
        sustainabilityAPI.getPublicSummary(id),
      ]);
      setRecords(recordResponse.data.records || []);
      setAssessments(assessmentResponse.data.assessments || []);
      setPublicSummary(publicResponse.data.sustainability || null);
    } catch (loadError) {
      flash(messageOf(loadError));
      setRecords([]);
      setAssessments([]);
      setPublicSummary(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLoad = (event) => {
    event.preventDefault();
    const id = batchIdInput.trim();
    setBatchId(id);
    if (id) loadBatch(id);
  };

  const refresh = () => {
    if (batchId) loadBatch(batchId);
    loadFactors();
    loadAdminData();
  };

  const factorMap = useMemo(() => {
    const map = new Map();
    activeFactors.forEach((factor) => map.set(factor.key, factor));
    return map;
  }, [activeFactors]);

  const onSelectFactor = (key) => {
    const factor = factorMap.get(key);
    setRecordForm((current) => ({
      ...current,
      factorKey: key,
      category: factor?.category || current.category,
      unit: factor?.activityUnit || current.unit,
    }));
  };

  const submitRecord = async (event) => {
    event.preventDefault();
    if (!batchId) {
      flash('Load a batch before adding records.');
      return;
    }
    setBusy('record');
    flash();
    try {
      const payload = {
        category: recordForm.category,
        stage: recordForm.stage,
        factorKey: recordForm.factorKey,
        quantity: Number(recordForm.quantity) || 0,
        unit: recordForm.unit,
        dataOrigin: recordForm.dataOrigin,
        occurredAt: recordForm.occurredAt || undefined,
        location: recordForm.location,
        notes: recordForm.notes,
        evidence: {
          ipfsHash: recordForm.ipfsHash,
          documentHash: recordForm.documentHash,
        },
      };
      if (recordForm.distanceKm !== '') payload.distanceKm = Number(recordForm.distanceKm);
      if (recordForm.weightKg !== '') payload.weightKg = Number(recordForm.weightKg);

      await sustainabilityAPI.createRecord(batchId, payload);
      setRecordForm((current) => ({ ...current, quantity: '', distanceKm: '', weightKg: '', notes: '' }));
      await loadBatch(batchId);
      flash('', 'Sustainability record added.');
    } catch (submitError) {
      flash(messageOf(submitError));
    } finally {
      setBusy('');
    }
  };

  const computeAssessment = async () => {
    if (!batchId) return;
    setBusy('assessment');
    flash();
    try {
      const response = await sustainabilityAPI.computeAssessment(batchId, { status: assessmentStatus });
      await loadBatch(batchId);
      flash('', response.message || 'Assessment computed.');
    } catch (computeError) {
      flash(messageOf(computeError));
    } finally {
      setBusy('');
    }
  };

  const download = async (assessmentId, type) => {
    setBusy(`download-${assessmentId}-${type}`);
    flash();
    try {
      const blob = await sustainabilityAPI.downloadReport(batchId, assessmentId, type);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `agrichain-sustainability-${batchId}-${assessmentId}.${type}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      flash(messageOf(downloadError));
    } finally {
      setBusy('');
    }
  };

  const submitFactor = async (event) => {
    event.preventDefault();
    setBusy('factor');
    flash();
    try {
      await sustainabilityAPI.createEmissionFactor({
        ...factorForm,
        factorValueKgCo2ePerUnit: Number(factorForm.factorValueKgCo2ePerUnit),
      });
      setFactorForm((current) => ({ ...current, key: '', label: '', factorValueKgCo2ePerUnit: '', activityUnit: '', source: '', sourceUrl: '', notes: '' }));
      await Promise.all([loadFactors(), loadAdminData()]);
      flash('', 'Emission factor registered.');
    } catch (submitError) {
      flash(messageOf(submitError));
    } finally {
      setBusy('');
    }
  };

  const retireFactor = async (factorId) => {
    setBusy(`retire-${factorId}`);
    flash();
    try {
      await sustainabilityAPI.retireEmissionFactor(factorId);
      await Promise.all([loadFactors(), loadAdminData()]);
      flash('', 'Emission factor retired.');
    } catch (retireError) {
      flash(messageOf(retireError));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="min-h-screen bg-[#f7faf7] pb-16">
      <div className="max-w-6xl mx-auto px-4 pt-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Link to="/dashboard/admin" className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:text-emerald-900">
            <ArrowLeft className="w-4 h-4" />
            Back
          </Link>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>

        <div className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="h-11 w-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center flex-shrink-0">
              <Leaf className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Sustainability & carbon workspace</h1>
              <p className="text-sm text-gray-500 mt-1 max-w-3xl">
                Record environmental activity, compute a transparent record-based footprint, and publish a consumer
                eco-summary. Figures are estimates from submitted records, not certifications or a full life-cycle
                assessment.
              </p>
              {methodology && (
                <p className="mt-2 text-xs text-gray-500">
                  Methodology v{methodology.version} · result unit {methodology.resultUnit} · boundary:{' '}
                  {methodology.boundary?.label}
                </p>
              )}
            </div>
          </div>
        </div>

        <Toast error={error} message={message} />

        <form onSubmit={handleLoad} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={batchIdInput}
              onChange={(event) => setBatchIdInput(event.target.value)}
              placeholder="Enter batch ID to manage sustainability data"
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Load batch
          </button>
        </form>

        {batchId && (
          <>
            <div className="flex flex-wrap gap-2">
              {[
                ['records', 'Activity records'],
                ['assessments', 'Assessments'],
                ...(isAdmin ? [['factors', 'Emission factors']] : []),
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                    tab === value
                      ? 'bg-emerald-700 text-white'
                      : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {tab === 'records' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <form onSubmit={submitRecord} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-emerald-700" />
                    <h2 className="font-bold text-gray-900">Add activity record</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Emission factor</span>
                      <select
                        value={recordForm.factorKey}
                        onChange={(event) => onSelectFactor(event.target.value)}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        <option value="">Select a factor</option>
                        {activeFactors.map((factor) => (
                          <option key={`${factor.key}@${factor.version}`} value={factor.key}>
                            {factor.label} ({factor.key})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Category</span>
                      <select
                        value={recordForm.category}
                        onChange={(event) => setRecordForm((c) => ({ ...c, category: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        {(methodology?.categories || []).map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Stage</span>
                      <select
                        value={recordForm.stage}
                        onChange={(event) => setRecordForm((c) => ({ ...c, stage: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        {(methodology?.stages || []).map((stage) => (
                          <option key={stage} value={stage}>
                            {stage}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Data origin</span>
                      <select
                        value={recordForm.dataOrigin}
                        onChange={(event) => setRecordForm((c) => ({ ...c, dataOrigin: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        {(methodology?.dataOrigins || []).map((origin) => (
                          <option key={origin} value={origin}>
                            {origin}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Quantity</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={recordForm.quantity}
                        onChange={(event) => setRecordForm((c) => ({ ...c, quantity: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Unit</span>
                      <input
                        value={recordForm.unit}
                        onChange={(event) => setRecordForm((c) => ({ ...c, unit: event.target.value }))}
                        placeholder="kWh, kg, tonne-km"
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Distance (km, transport)</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={recordForm.distanceKm}
                        onChange={(event) => setRecordForm((c) => ({ ...c, distanceKm: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Weight (kg, transport)</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={recordForm.weightKg}
                        onChange={(event) => setRecordForm((c) => ({ ...c, weightKg: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Occurred at</span>
                      <input
                        type="datetime-local"
                        value={recordForm.occurredAt}
                        onChange={(event) => setRecordForm((c) => ({ ...c, occurredAt: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Location (optional)</span>
                      <input
                        value={recordForm.location}
                        onChange={(event) => setRecordForm((c) => ({ ...c, location: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>
                  <label className="text-sm block">
                    <span className="font-semibold text-gray-800 block mb-1">Notes (optional)</span>
                    <textarea
                      rows={2}
                      value={recordForm.notes}
                      onChange={(event) => setRecordForm((c) => ({ ...c, notes: event.target.value }))}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={recordForm.ipfsHash}
                      onChange={(event) => setRecordForm((c) => ({ ...c, ipfsHash: event.target.value }))}
                      placeholder="Evidence IPFS CID (optional)"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono"
                    />
                    <input
                      value={recordForm.documentHash}
                      onChange={(event) => setRecordForm((c) => ({ ...c, documentHash: event.target.value }))}
                      placeholder="Evidence SHA-256 (optional)"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy === 'record' || !canManage}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {busy === 'record' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Add record
                  </button>
                </form>

                <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="font-bold text-gray-900">Records ({records.length})</h2>
                  </div>
                  {records.length === 0 ? (
                    <p className="text-sm text-gray-500">No sustainability records for this batch yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-[32rem] overflow-auto pr-1">
                      {records.map((record) => (
                        <div key={record._id} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold capitalize text-gray-900">{record.category}</span>
                            <span className="rounded-full bg-white border border-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                              {record.dataOrigin}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-gray-700">
                            {formatNumber(record.quantity)} {record.unit} · factor {record.factorKey}
                          </p>
                          {(record.distanceKm || record.weightKg) && (
                            <p className="text-xs text-gray-500">
                              {record.distanceKm ? `${record.distanceKm} km` : ''}
                              {record.distanceKm && record.weightKg ? ' · ' : ''}
                              {record.weightKg ? `${record.weightKg} kg` : ''}
                            </p>
                          )}
                          <p className="text-xs text-gray-500 mt-0.5">{formatDate(record.occurredAt)}</p>
                          {record.calculationWarning && (
                            <p className="mt-1 text-xs text-amber-700">{record.calculationWarning}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'assessments' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-end gap-3">
                  <label className="text-sm">
                    <span className="font-semibold text-gray-800 block mb-1">New assessment status</span>
                    <select
                      value={assessmentStatus}
                      onChange={(event) => setAssessmentStatus(event.target.value)}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
                    >
                      <option value="final">final (publish to passport)</option>
                      <option value="draft">draft (internal only)</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={computeAssessment}
                    disabled={busy === 'assessment' || records.length === 0}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {busy === 'assessment' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gauge className="w-4 h-4" />}
                    Compute assessment
                  </button>
                  <p className="text-xs text-gray-500 max-w-sm">
                    Computation is deterministic and creates a new version. Final assessments appear in the consumer
                    passport.
                  </p>
                </div>

                {assessments.length === 0 ? (
                  <p className="text-sm text-gray-500">No assessment versions yet.</p>
                ) : (
                  <div className="space-y-2">
                    {assessments.map((assessment) => (
                      <div key={assessment._id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-gray-900">
                              Version {assessment.version}{' '}
                              <span
                                className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                                  assessment.status === 'final'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-gray-200 text-gray-700'
                                }`}
                              >
                                {assessment.status}
                              </span>
                            </p>
                            <p className="text-xs text-gray-500">{formatDate(assessment.computedAt)}</p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => download(assessment._id, 'csv')}
                              disabled={busy === `download-${assessment._id}-csv`}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              <Download className="w-3.5 h-3.5" /> CSV
                            </button>
                            <button
                              type="button"
                              onClick={() => download(assessment._id, 'pdf')}
                              disabled={busy === `download-${assessment._id}-pdf`}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              <Download className="w-3.5 h-3.5" /> PDF
                            </button>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                          <div className="rounded-lg bg-emerald-50 p-2">
                            <p className="text-[10px] uppercase tracking-wide text-emerald-700">Total</p>
                            <p className="font-semibold text-emerald-900">{formatNumber(assessment.totals?.kgCo2e)} kg CO2e</p>
                          </div>
                          <div className="rounded-lg bg-gray-50 p-2">
                            <p className="text-[10px] uppercase tracking-wide text-gray-500">Coverage</p>
                            <p className="font-semibold text-gray-900">{formatNumber(assessment.coverage?.percent)}%</p>
                          </div>
                          <div className="rounded-lg bg-gray-50 p-2">
                            <p className="text-[10px] uppercase tracking-wide text-gray-500">Data quality</p>
                            <p className="font-semibold text-gray-900">
                              {formatNumber(assessment.dataQuality?.score)}/100 ({assessment.dataQuality?.confidence})
                            </p>
                          </div>
                          <div className="rounded-lg bg-gray-50 p-2">
                            <p className="text-[10px] uppercase tracking-wide text-gray-500">Unaccounted</p>
                            <p className="font-semibold text-gray-900">{assessment.coverage?.unaccountedRecords || 0}</p>
                          </div>
                        </div>
                        <p className="mt-2 font-mono text-[10px] text-gray-400 break-all">
                          {assessment.assessmentHash}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <EcoSummary sustainability={publicSummary} language="en" />
              </div>
            )}

            {tab === 'factors' && isAdmin && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <form onSubmit={submitFactor} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm space-y-3">
                  <div className="flex items-center gap-2">
                    <Factory className="w-4 h-4 text-emerald-700" />
                    <h2 className="font-bold text-gray-900">Register emission factor</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Key</span>
                      <input
                        value={factorForm.key}
                        onChange={(event) => setFactorForm((c) => ({ ...c, key: event.target.value }))}
                        placeholder="transport.truck.diesel"
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Category</span>
                      <select
                        value={factorForm.category}
                        onChange={(event) => setFactorForm((c) => ({ ...c, category: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        {(methodology?.categories || []).map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm sm:col-span-2">
                      <span className="font-semibold text-gray-800 block mb-1">Label</span>
                      <input
                        value={factorForm.label}
                        onChange={(event) => setFactorForm((c) => ({ ...c, label: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">kg CO2e per unit</span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={factorForm.factorValueKgCo2ePerUnit}
                        onChange={(event) => setFactorForm((c) => ({ ...c, factorValueKgCo2ePerUnit: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm">
                      <span className="font-semibold text-gray-800 block mb-1">Activity unit</span>
                      <input
                        value={factorForm.activityUnit}
                        onChange={(event) => setFactorForm((c) => ({ ...c, activityUnit: event.target.value }))}
                        placeholder="kWh, kg, tonne-km"
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm sm:col-span-2">
                      <span className="font-semibold text-gray-800 block mb-1">Documented source</span>
                      <input
                        value={factorForm.source}
                        onChange={(event) => setFactorForm((c) => ({ ...c, source: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                        required
                      />
                    </label>
                    <label className="text-sm sm:col-span-2">
                      <span className="font-semibold text-gray-800 block mb-1">Source URL (optional)</span>
                      <input
                        value={factorForm.sourceUrl}
                        onChange={(event) => setFactorForm((c) => ({ ...c, sourceUrl: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-sm sm:col-span-2">
                      <span className="font-semibold text-gray-800 block mb-1">Verification status</span>
                      <select
                        value={factorForm.verification}
                        onChange={(event) => setFactorForm((c) => ({ ...c, verification: event.target.value }))}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                      >
                        <option value="placeholder-needs-review">Placeholder — needs review</option>
                        <option value="documented-source">Documented source</option>
                      </select>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy === 'factor'}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {busy === 'factor' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Register factor
                  </button>
                </form>

                <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                  <h2 className="font-bold text-gray-900 mb-3">Emission factors ({allFactors.length})</h2>
                  {analytics && (
                    <p className="mb-3 text-xs text-gray-500">
                      {analytics.factors?.active}/{analytics.factors?.total} active · {analytics.assessments?.final} final
                      assessments · {analytics.records?.total} records
                    </p>
                  )}
                  <div className="space-y-2 max-h-[32rem] overflow-auto pr-1">
                    {allFactors.map((factor) => (
                      <div key={factor._id} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-gray-900">{factor.label}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              factor.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                            }`}
                          >
                            {factor.status}
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 mt-0.5 font-mono">{factor.key} · v{factor.version}</p>
                        <p className="text-xs text-gray-600">
                          {factor.factorValueKgCo2ePerUnit} kg CO2e / {factor.activityUnit} · {factor.category}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5">Source: {factor.source}</p>
                        {factor.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => retireFactor(factor._id)}
                            disabled={busy === `retire-${factor._id}`}
                            className="mt-2 text-[11px] font-semibold text-red-700 hover:text-red-800 disabled:opacity-60"
                          >
                            Retire factor
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {!batchId && (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white p-8 text-center">
            <Leaf className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
            <p className="text-sm text-gray-600">Load a batch to manage records and compute assessments.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Sustainability;
