import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center bg-[#080a16] p-6 text-center text-slate-100">
      <p className="text-5xl font-extrabold text-violet-300">404</p>
      <h1 className="mt-3 text-xl font-bold text-slate-900">This page does not exist</h1>
      <p className="mt-1 text-sm text-slate-300">The link may be broken, or the page may have been moved.</p>
      <Link to="/" className="btn-primary mt-6">Go to the dashboard</Link>
    </main>
  );
}
