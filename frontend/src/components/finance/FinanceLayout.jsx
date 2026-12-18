import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Briefcase,
  BarChart3,
  ChevronRight,
  FileBarChart,
  Coins,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sprout,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBlockchain } from '../../context/BlockchainContext';
import { financeNotificationAPI } from '../../services/financeApi';
import { shortAddress } from '../../utils/financeFormat';

const financierLinks = [
  { to: '/finance', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/finance/farmers', label: 'Farmers', icon: Sprout },
  { to: '/finance/applications', label: 'Applications', icon: Briefcase },
  { to: '/finance/offers', label: 'Offers', icon: Coins },
  { to: '/finance/loans', label: 'Loan book', icon: Coins },
  { to: '/finance/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/finance/reports', label: 'Reports', icon: FileBarChart },
  { to: '/finance/notifications', label: 'Notifications', icon: Bell },
  { to: '/finance/profile', label: 'Organization', icon: Users },
];

const farmerLinks = [
  { to: '/finance/farmer', label: 'My finance', icon: LayoutDashboard, end: true },
  { to: '/finance/farmer/profile', label: 'Financial profile', icon: Users },
  { to: '/finance/farmer/apply', label: 'Apply for credit', icon: Coins },
  { to: '/finance/farmer/loans', label: 'My loans', icon: Briefcase },
  { to: '/finance/farmer/expenses', label: 'Farm expenses', icon: FileBarChart },
  { to: '/finance/farmer/consents', label: 'Data sharing', icon: ShieldCheck },
  { to: '/finance/farmer/notifications', label: 'Notifications', icon: Bell },
];

const adminLinks = [
  { to: '/finance/admin', label: 'Verification queue', icon: ShieldCheck },
  { to: '/finance', label: 'Finance overview', icon: LayoutDashboard, end: true },
  { to: '/finance/applications', label: 'Applications', icon: Briefcase },
  { to: '/finance/offers', label: 'Offers', icon: Coins },
  { to: '/finance/loans', label: 'Loan book', icon: Coins },
  { to: '/finance/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/finance/reports', label: 'Reports', icon: FileBarChart },
  { to: '/finance/notifications', label: 'Notifications', icon: Bell },
];

const FinanceLayout = () => {
  const { user, logout } = useAuth();
  const { account, connected, connectWallet, disconnectWallet } = useBlockchain();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  const isFarmer = user?.role === 'Farmer';
  const links = user?.role === 'Admin' ? adminLinks : isFarmer ? farmerLinks : financierLinks;

  useEffect(() => {
    let active = true;
    financeNotificationAPI
      .list({ unread: 'true' })
      .then((payload) => {
        if (active) setUnread(Number(payload.unread) || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/finance/login');
  };

  const profile = user?.financierProfile;
  const verification = profile?.verificationStatus || 'NotSubmitted';
  const showBanner =
    !isFarmer &&
    user?.role === 'Financier' &&
    verification !== 'Verified' &&
    verification !== 'Rejected';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex">
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 bg-slate-950 text-slate-100 transform transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-full flex flex-col">
          <div className="px-6 py-6 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-black text-xl">
                A
              </div>
              <div>
                <p className="font-bold text-lg leading-tight">AgriChain Finance</p>
                <p className="text-xs uppercase tracking-[0.18em] text-emerald-300">
                  Credit infrastructure
                </p>
              </div>
            </div>
            <div className="mt-5 rounded-2xl bg-white/5 border border-white/10 px-4 py-3">
              <p className="text-xs text-slate-400">Signed in as</p>
              <p className="font-semibold truncate">{user?.name}</p>
              <p className="text-xs text-emerald-300">{user?.role}</p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {links.map((link) => {
              const Icon = link.icon;
              return (
                <NavLink
                  key={`${link.to}-${link.label}`}
                  to={link.to}
                  end={link.end}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                      isActive
                        ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`
                  }
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="flex-1">{link.label}</span>
                  {link.label === 'Notifications' && unread > 0 && (
                    <span className="min-w-6 h-6 px-1.5 rounded-full bg-rose-500 text-white text-xs flex items-center justify-center">
                      {unread}
                    </span>
                  )}
                  <ChevronRight className="w-4 h-4 opacity-40" />
                </NavLink>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-400 mb-2">Wallet</p>
              {connected && account ? (
                <button
                  onClick={disconnectWallet}
                  className="w-full flex items-center gap-2 rounded-xl bg-slate-800 px-3 py-2 text-sm"
                  title={account}
                >
                  <Wallet className="w-4 h-4 text-emerald-300" />
                  <span className="font-mono text-xs">{shortAddress(account)}</span>
                </button>
              ) : (
                <button
                  onClick={connectWallet}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 text-slate-950 px-3 py-2 text-sm font-semibold"
                >
                  <Wallet className="w-4 h-4" /> Connect wallet
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {open && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 bg-slate-950/50 z-30 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="flex-1 lg:ml-72 min-w-0">
        <header className="sticky top-0 z-20 bg-slate-100/90 backdrop-blur border-b border-slate-200">
          <div className="px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                className="lg:hidden p-2 rounded-lg bg-white border border-slate-200"
                onClick={() => setOpen(true)}
              >
                {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <div>
                <p className="text-xs uppercase tracking-widest text-slate-500">
                  {isFarmer ? 'Farmer credit desk' : 'Lending operations'}
                </p>
                <p className="font-semibold text-slate-800 hidden sm:block">
                  Deterministic, blockchain-verified agricultural credit
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {connected && account && (
                <span className="hidden md:inline-flex items-center gap-2 rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  {shortAddress(account)}
                </span>
              )}
              <NavLink
                to={isFarmer ? '/finance/farmer/notifications' : '/finance/notifications'}
                className="relative p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
              >
                <Bell className="w-5 h-5" />
                {unread > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center">
                    {unread}
                  </span>
                )}
              </NavLink>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 rounded-lg bg-slate-900 text-white px-3 py-2 text-sm font-medium hover:bg-slate-800"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
        </header>

        <main className="px-4 sm:px-8 py-6">
          {showBanner && (
            <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">Verification is {verification.toLowerCase()}</p>
                <p className="text-amber-700">
                  You can review farmers and prepare offers after an administrator verifies your
                  organization. Complete your organization profile to speed this up.
                </p>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default FinanceLayout;
