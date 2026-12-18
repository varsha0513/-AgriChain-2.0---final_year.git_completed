import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { financeNotificationAPI } from '../../services/financeApi';
import {
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusBadge,
} from '../../components/finance/FinanceUI';
import { formatDateTime } from '../../utils/financeFormat';

const FinanceNotifications = () => {
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState('All');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await financeNotificationAPI.list();
      setNotifications(payload.data || []);
      setUnread(Number(payload.unread) || 0);
    } catch (requestError) {
      setError(requestError.message || 'Could not load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    try {
      await financeNotificationAPI.markRead(id);
      setNotifications((current) =>
        current.map((item) => (item._id === id ? { ...item, isRead: true } : item))
      );
      setUnread((current) => Math.max(0, current - 1));
    } catch (requestError) {
      setError(requestError.message || 'Could not mark notification as read');
    }
  };

  const markAll = async () => {
    setBusy(true);
    try {
      await financeNotificationAPI.markAllRead();
      await load();
    } catch (requestError) {
      setError(requestError.message || 'Could not mark notifications as read');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingBlock label="Loading notifications..." />;
  if (error) return <ErrorBlock message={error} onRetry={load} />;

  const visible = notifications.filter((item) =>
    filter === 'Unread' ? !item.isRead : filter === 'Read' ? item.isRead : true
  );

  return (
    <div>
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description={`${unread} unread finance update${unread === 1 ? '' : 's'}.`}
        action={
          <button
            onClick={markAll}
            disabled={busy || unread === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
        }
      />

      <div className="flex gap-2 mb-4">
        {['All', 'Unread', 'Read'].map((option) => (
          <button
            key={option}
            onClick={() => setFilter(option)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              filter === option
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600'
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications"
          description="Application, offer, loan, and repayment updates will appear here."
        />
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {visible.map((notification) => {
            const content = (
              <div className="px-5 py-4 flex items-start gap-4">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    notification.isRead
                      ? 'bg-slate-100 text-slate-500'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-slate-900">{notification.title}</p>
                    {!notification.isRead && (
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    )}
                  </div>
                  <p className="text-sm text-slate-500 mt-1">{notification.message}</p>
                  <p className="text-xs text-slate-400 mt-2">
                    {formatDateTime(notification.createdAt)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <StatusBadge status={notification.type} />
                  {!notification.isRead && (
                    <button
                      onClick={(event) => {
                        event.preventDefault();
                        markRead(notification._id);
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            );
            return notification.link ? (
              <Link key={notification._id} to={notification.link} className="block hover:bg-slate-50">
                {content}
              </Link>
            ) : (
              <div key={notification._id} className="hover:bg-slate-50">
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default FinanceNotifications;
