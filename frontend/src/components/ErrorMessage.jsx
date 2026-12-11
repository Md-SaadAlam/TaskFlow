// Shows an error. If onRetry is given, a "Try again" button is shown.
export default function ErrorMessage({ message, onRetry }) {
  return (
    <div className="rounded-xl border border-rose-300/25 bg-rose-400/[0.08] p-4 text-sm text-rose-100" role="alert">
      <p className="font-semibold text-rose-100">Something went wrong</p>
      <p className="mt-1 text-rose-100">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary btn-sm mt-3">
          Try again
        </button>
      )}
    </div>
  );
}
