import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import { formatDateTime } from '../utils/format';

export default function Notifications() {
  const navigate = useNavigate();
  const [data, setData] = useState({ notifications: [], unreadCount: 0, page: 1, pages: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setData(await notificationApi.list({ page, limit: 20 }));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [page]);

  async function openNotification(notification) {
    try {
      if (!notification.readAt) await notificationApi.markRead(notification._id);
      navigate(`/tasks/${notification.entityId}`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function markAllRead() {
    setBusy(true);
    setError('');
    try {
      await notificationApi.markAllRead();
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="dashboard-eyebrow">UPDATES THAT MATTER</p><h1 className="page-title">Notifications</h1><p className="mt-1 text-sm text-slate-400">{data.unreadCount} unread notification{data.unreadCount === 1 ? '' : 's'}.</p></div><button type="button" className="btn-secondary" disabled={!data.unreadCount || busy} onClick={markAllRead}>{busy ? 'Marking...' : 'Mark all as read'}</button></header>
      {error && <ErrorMessage message={error} onRetry={load} />}
      {loading ? <Loading label="Loading notifications..." /> : data.notifications.length === 0
        ? <EmptyState title="You're all caught up" message="Relevant task assignments, updates, comments, and deadline reminders will appear here." />
        : <section className="glass-lg divide-y divide-white/10">
          {data.notifications.map((notification) => <button key={notification._id} type="button" onClick={() => openNotification(notification)} className={`flex w-full items-start gap-3 p-4 text-left hover:bg-white/[0.04] sm:p-5 ${notification.readAt ? '' : 'bg-indigo-400/[0.055]'}`}>
            <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${notification.readAt ? 'bg-slate-600' : 'bg-violet-300'}`} aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm text-slate-100">{notification.title}</b><time className="text-xs text-slate-500">{formatDateTime(notification.createdAt)}</time></span><span className="mt-1 block text-sm text-slate-300">{notification.message}</span>{notification.actor?.name && <span className="mt-1 block text-xs text-slate-500">From {notification.actor.name}</span>}</span>
          </button>)}
          <div className="flex items-center justify-between p-4 text-xs text-slate-400"><span>Page {page} of {Math.max(data.pages, 1)}</span><div className="flex gap-2"><button type="button" className="btn-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><button type="button" className="btn-secondary px-3 py-1.5" disabled={page >= data.pages} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
        </section>}
    </div>
  );
}
