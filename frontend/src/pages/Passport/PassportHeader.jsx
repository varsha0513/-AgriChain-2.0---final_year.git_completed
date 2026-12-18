import React from 'react';
import { Link } from 'react-router-dom';
import { Leaf, QrCode, Languages } from 'lucide-react';
import { translatePassport, otherPassportLanguage } from './passportI18n';

const PassportHeader = ({ language, onLanguageChange, compact = false }) => {
  const t = (key) => translatePassport(language, key);
  const nextLanguage = otherPassportLanguage(language);

  return (
    <header className="border-b border-emerald-100 bg-white/95 backdrop-blur sticky top-0 z-40 print:hidden">
      <div className={`${compact ? 'max-w-4xl' : 'max-w-5xl'} mx-auto px-4 py-3 flex items-center justify-between gap-3`}>
        <Link to="/scan" className="flex items-center gap-2 min-w-0">
          <span className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
            <Leaf className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold text-emerald-900 truncate">{t('appName')}</span>
            <span className="block text-[11px] text-gray-500 truncate">{t('passport')}</span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <Link
            to="/scan"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">{t('scanQr')}</span>
          </Link>
          <Link
            to="/login"
            className="hidden sm:inline-flex rounded-lg px-2.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
          >
            {t('login')}
          </Link>
          <button
            type="button"
            onClick={() => onLanguageChange?.(nextLanguage)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
            aria-label="Change language"
          >
            <Languages className="w-4 h-4" />
            {t('language')}
          </button>
        </div>
      </div>
    </header>
  );
};

export default PassportHeader;
