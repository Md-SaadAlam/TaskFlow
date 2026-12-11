export default function EmptyState({ title, message, action }) {
  return (
    <div className="glass-sm rounded-xl border border-white/10 px-6 py-12 text-center">
      <h3 className="text-base font-bold text-slate-100">{title}</h3>
      {message && <p className="mx-auto mt-1 max-w-md text-sm text-slate-300">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
