import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { searchApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import Icon from './Icons';

function Highlight({ text, query }) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = String(text || '').split(new RegExp(`(${escaped})`, 'ig'));
  return parts.map((part, index) => part.toLowerCase() === query.toLowerCase()
    ? <mark key={index} className="rounded bg-violet-300/20 text-inherit">{part}</mark>
    : part);
}

export default function GlobalSearch() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ projects: [], tasks: [] });
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(0);
  const items = useMemo(() => [
    ...results.projects.map((item) => ({ ...item, kind: 'project', to: `/projects/${item._id}` })),
    ...results.tasks.map((item) => ({ ...item, kind: 'task', to: `/tasks/${item._id}` })),
  ], [results]);

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults({ projects: [], tasks: [] });
      setLoading(false);
      setError('');
      return undefined;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const data = await searchApi.search({ q: query.trim() });
        if (active) {
          setResults(data);
          setSelected(0);
          setError('');
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError, 'Search is unavailable.'));
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  function openResult(item) {
    setOpen(false);
    setQuery('');
    navigate(item.to);
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    } else if (event.key === 'ArrowDown' && items.length) {
      event.preventDefault();
      setSelected((value) => (value + 1) % items.length);
    } else if (event.key === 'ArrowUp' && items.length) {
      event.preventDefault();
      setSelected((value) => (value - 1 + items.length) % items.length);
    } else if (event.key === 'Enter' && items[selected]) {
      event.preventDefault();
      openResult(items[selected]);
    }
  }

  return (
    <div className="relative min-w-0 flex-1 md:max-w-xl">
      <label className="sr-only" htmlFor="global-search">Search projects and tasks</label>
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 focus-within:border-violet-300/50">
        <Icon name="search" className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          ref={inputRef}
          id="global-search"
          className="w-full bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-500"
          placeholder="Search projects and tasks..."
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-expanded={open}
          aria-controls="global-search-results"
          autoComplete="off"
        />
        {query && <button type="button" className="rounded p-1 text-slate-400 hover:text-white" aria-label="Clear search" onClick={() => { setQuery(''); setResults({ projects: [], tasks: [] }); inputRef.current?.focus(); }}><Icon name="close" className="h-3.5 w-3.5" /></button>}
        <kbd className="hidden shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-500 sm:block">Ctrl K</kbd>
      </div>
      {open && (query.trim().length >= 2 || error) && (
        <div id="global-search-results" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border border-white/15 bg-[#111429] p-2 shadow-2xl">
          {loading && <p className="px-3 py-4 text-sm text-slate-400">Searching...</p>}
          {error && <p className="px-3 py-4 text-sm text-rose-300" role="alert">{error}</p>}
          {!loading && !error && items.length === 0 && <p className="px-3 py-4 text-sm text-slate-400">No matching projects or tasks.</p>}
          {results.projects.length > 0 && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-500">Projects</p>}
          {items.map((item, index) => item.kind === 'project' && (
            <button
              type="button"
              role="option"
              aria-selected={selected === index}
              key={`${item.kind}-${item._id}`}
              onMouseEnter={() => setSelected(index)}
              onClick={() => openResult(item)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ${selected === index ? 'bg-violet-400/15' : 'hover:bg-white/[0.06]'}`}
            >
              <span className="mt-0.5 rounded-md bg-indigo-400/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-200">{item.kind}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-100"><Highlight text={item.name} query={query.trim()} /></span>
                <span className="block truncate text-xs text-slate-400">{item.kind === 'task' ? `${item.project?.name || 'Task'} · ${item.status}` : item.description || item.workspace?.name}</span>
              </span>
            </button>
          ))}
          {results.tasks.length > 0 && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-500">Tasks</p>}
          {items.map((item, index) => item.kind === 'task' && (
            <button
              type="button"
              role="option"
              aria-selected={selected === index}
              key={`${item.kind}-${item._id}`}
              onMouseEnter={() => setSelected(index)}
              onClick={() => openResult(item)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ${selected === index ? 'bg-violet-400/15' : 'hover:bg-white/[0.06]'}`}
            >
              <span className="mt-0.5 rounded-md bg-indigo-400/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-200">task</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-100"><Highlight text={item.title} query={query.trim()} /></span>
                <span className="block truncate text-xs text-slate-400">{item.project?.name || 'Task'} · {item.status}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
