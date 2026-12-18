import React, { useState } from 'react';
import { Download, FileSpreadsheet, FileText, ShieldCheck } from 'lucide-react';
import { financeReportAPI } from '../../services/financeApi';
import { ErrorBlock, PageHeader, SectionCard } from '../../components/finance/FinanceUI';
import { useAuth } from '../../context/AuthContext';

const reports = [
  {
    type: 'portfolio',
    title: 'Loan portfolio',
    description: 'Every facility with principal, rates, status, outstanding balance, and terms hash.',
  },
  {
    type: 'repayments',
    title: 'Repayment ledger',
    description: 'Installment-level dues, paid amounts, statuses, and verified transaction references.',
  },
  {
    type: 'applications',
    title: 'Applications',
    description: 'Requested amounts, purpose, health snapshot, and application status history.',
  },
  {
    type: 'health',
    title: 'Financial health',
    description: 'Current prototype health scores, score bands, confidence, and factor coverage.',
  },
];

const FinanceReports = () => {
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const download = async (type, format) => {
    setBusy(`${type}-${format}`);
    setError('');
    try {
      const response = await financeReportAPI.download(type, format);
      const blob = new Blob([response.data], {
        type: response.headers?.['content-type'] || 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `agrichain-finance-${type}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(requestError.message || 'Could not generate this report');
    } finally {
      setBusy('');
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Export centre"
        title="Reports"
        description={
          user?.role === 'Farmer'
            ? 'Download your own applications, loans, repayment history, and health score.'
            : 'Download portfolio, repayment, application, and health-score reports for your organization.'
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBlock message={error} />
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {reports.map((report) => (
          <SectionCard key={report.type} title={report.title} description={report.description}>
            <div className="p-5 flex flex-wrap gap-3">
              <button
                onClick={() => download(report.type, 'csv')}
                disabled={Boolean(busy)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {busy === `${report.type}-csv` ? 'Preparing...' : 'CSV'}
              </button>
              <button
                onClick={() => download(report.type, 'pdf')}
                disabled={Boolean(busy)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <FileText className="w-4 h-4" />
                {busy === `${report.type}-pdf` ? 'Preparing...' : 'PDF'}
              </button>
            </div>
          </SectionCard>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 flex items-start gap-3 text-sm text-slate-600">
        <ShieldCheck className="w-5 h-5 text-emerald-600 mt-0.5" />
        <div>
          <p className="font-semibold text-slate-800">Test-ledger values</p>
          <p className="mt-1">
            Reports are generated from recorded prototype data. All amounts are INR paise on a
            local test ledger and are not real disbursements or income.
          </p>
        </div>
        <Download className="w-4 h-4 text-slate-300 ml-auto" />
      </div>
    </div>
  );
};

export default FinanceReports;
