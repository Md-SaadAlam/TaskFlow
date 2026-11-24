import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import Icon from './Icons';

function timeAgo(value) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function NotificationBell() {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  async function refreshCount() {
    try {
      const data = await notificationApi.unreadCount();
      setCount(data.count);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function loadNotifications() {
    setError('');
    try {
      const data = await notificationApi.list({ limit: 8 });
      setNotifications(data.notifications);
      setCount(data.unreadCount);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  useEffect(() => {
    refreshCount();
    const timer = window.setInterval(refreshCount, 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (open) loadNotifications();
  }, [open]);

  async function openNotification(notification) {
    try {
      if (!notification.readAt) {
        await notificationApi.markRead(notification._id);
        setNotifications((current) => current.map((item) =>
          item._id === notification._id ? { ...item, readAt: new Date().toISOString() } : item
        ));
        setCount((current) => Math.max(0, current - 1));
      }
      setOpen(false);
      navigate(`/tasks/${notification.entityId}`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="relative rounded-xl border border-white/10 bg-white/[0.045] p-2.5 text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-violet-300"
        aria-label={`Notifications${count ? `, ${count} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="bell" className="h-5 w-5" />
        {count > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-violet-500 px-1 text-center text-[10px] font-bold leading-5 text-white">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-white/15 bg-[#111429] shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-100">Notifications</h2>
            <button type="button" className="text-xs text-indigo-200 hover:text-white" onClick={() => { setOpen(false); navigate('/notifications'); }}>View all</button>
          </div>
          {error && <p className="px-4 py-3 text-xs text-rose-300" role="alert">{error}</p>}
          {!error && notifications.length === 0 && <p className="px-4 py-6 text-center text-sm text-slate-400">You're all caught up.</p>}
          <ul className="max-h-96 divide-y divide-white/[0.07] overflow-y-auto">
            {notifications.map((item) => (
              <li key={item._id}>
                <button type="button" onClick={() => openNotification(item)} className={`w-full px-4 py-3 text-left hover:bg-white/[0.06] ${item.readAt ? '' : 'bg-indigo-400/[0.06]'}`}>
                  <span className="flex items-start gap-2">
                    {!item.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-violet-300" />}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-100">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-400">{item.message}</span>
                      <span className="mt-1 block text-[10px] text-slate-500">{timeAgo(item.createdAt)}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
