import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const ToastContext = createContext(null);

// Small pop-up messages ("Task created", "Could not save...") that disappear by themselves.
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const showWakeNotice = () => setNotice('Waking the server…');
    const clearWakeNotice = () => setNotice('');
    window.addEventListener('api:slow-start', showWakeNotice);
    window.addEventListener('api:ready', clearWakeNotice);
    return () => {
      window.removeEventListener('api:slow-start', showWakeNotice);
      window.removeEventListener('api:ready', clearWakeNotice);
    };
  }, []);

  const addToast = useCallback((message, type) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, type }]);
    setTimeout(() => setToasts((current) => current.filter((t) => t.id !== id)), 4000);
  }, []);

  const showSuccess = useCallback((message) => addToast(message, 'success'), [addToast]);
  const showError = useCallback((message) => addToast(message, 'error'), [addToast]);

  return (
    <ToastContext.Provider value={{ showSuccess, showError }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite" aria-atomic="false">
        {notice && <div className="glass-sm pointer-events-auto w-full max-w-sm rounded-lg border border-indigo-300/20 bg-indigo-950/90 px-4 py-3 text-sm font-medium text-indigo-100 shadow-lg" role="status">{notice}</div>}
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`glass-sm pointer-events-auto w-full max-w-sm rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${
              toast.type === 'success' ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'
            }`}
            role="status"
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
