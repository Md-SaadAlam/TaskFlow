import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { projectApi, reportApi, workspaceApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { TASK_STATUSES } from '../utils/constants';
import { formatDate, formatDateTime } from '../utils/format';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import { StatusBadge, PriorityBadge } from '../components/Badges';

const EMPTY_REPORT = { summary: {}, statuses: [], priorities: [], projects: [], workload: [], tasks: [], history: [], completedContributions: [], totalTasks: 0, page: 1 };

function Metric({ label, value, detail }) {
  return <article className="glass-sm report-metric"><span>{label}</span><strong>{value ?? 0}</strong>{detail && <small>{detail}</small>}</article>;
}

function Distribution({ title, rows }) {
  const maximum = Math.max(1, ...rows.map((row) => row.count));
  return <section className="glass-lg space-y-4 p-5">
    <h2 className="text-base font-semibold text-slate-100">{title}</h2>
    {!rows.length && <p className="text-sm text-slate-400">No records for these filters.</p>}
    {rows.map((row) => <div key={row._id}>
      <div className="mb-1 flex justify-between text-xs"><span className="text-slate-300">{row._id}</span><span className="text-slate-400">{row.count}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-blue-400" style={{ width: `${Math.max(3, (row.count / maximum) * 100)}%` }} /></div>
    </div>)}
  </section>;
}

export default function Reports() {
  const [workspaces, setWorkspaces] = useState([]);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [filters, setFilters] = useState({ workspace: '', project: '', status: '', priority: '', assignee: '', from: '', to: '' });
  const [report, setReport] = useState(EMPTY_REPORT);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const selectedWorkspace = useMemo(() => workspaces.find((workspace) => workspace._id === filters.workspace), [workspaces, filters.workspace]);
  const canManageReports = selectedWorkspace
    ? selectedWorkspace.canManageTasks
    : workspaces.some((workspace) => workspace.canManageTasks);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [workspaceData, projectData] = await Promise.all([workspaceApi.list(), projectApi.list()]);
        if (!active) return;
        setWorkspaces(workspaceData.workspaces);
        setProjects(projectData.projects);
        const adminWorkspaces = workspaceData.workspaces.filter((workspace) => workspace.canManageTasks);
        const workspaceDetails = await Promise.all(adminWorkspaces.map((workspace) => workspaceApi.get(workspace._id)));
        if (active) {
          const allMembers = workspaceDetails.flatMap((item) => item.members);
          setMembers([...new Map(allMembers.map((member) => [member._id, member])).values()]);
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    loadOptions();
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = Object.fromEntries(Object.entries({ ...filters, page, limit: 20 }).filter(([, value]) => value !== ''));
    reportApi.list(params)
      .then((data) => { if (active) setReport(data); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, page, reloadKey]);

  async function exportCsv() {
    setExporting(true);
    setError('');
    try {
      const response = await reportApi.exportCsv(filters);
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'teamsync-report.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setExporting(false);
    }
  }

  const summary = report.summary || EMPTY_REPORT.summary;
  const visibleProjects = filters.workspace ? projects.filter((project) => (project.workspace?._id || project.workspace) === filters.workspace) : projects;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="dashboard-eyebrow">WORK INSIGHTS</p><h1 className="page-title">Reports</h1><p className="mt-1 text-sm text-slate-400">{report.scope === 'personal' ? 'Your assignments and recorded contributions.' : 'Authorized team and workspace performance.'}</p></div>
        <button type="button" className="btn-secondary" disabled={exporting || loading} onClick={exportCsv}>{exporting ? 'Preparing CSV...' : 'Export filtered CSV'}</button>
      </header>

      <section className="glass-lg grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div><label className="label" htmlFor="report-workspace">Workspace</label><select id="report-workspace" className="input" value={filters.workspace} onChange={(event) => { setFilters({ ...filters, workspace: event.target.value, project: '' }); setPage(1); }}><option value="">All accessible</option>{workspaces.map((workspace) => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}</select></div>
        <div><label className="label" htmlFor="report-project">Project</label><select id="report-project" className="input" value={filters.project} onChange={(event) => { setFilters({ ...filters, project: event.target.value }); setPage(1); }}><option value="">All projects</option>{visibleProjects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select></div>
        <div><label className="label" htmlFor="report-status">Status</label><select id="report-status" className="input" value={filters.status} onChange={(event) => { setFilters({ ...filters, status: event.target.value }); setPage(1); }}><option value="">All statuses</option>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></div>
        <div><label className="label" htmlFor="report-priority">Priority</label><select id="report-priority" className="input" value={filters.priority} onChange={(event) => { setFilters({ ...filters, priority: event.target.value }); setPage(1); }}><option value="">All priorities</option>{['Low', 'Medium', 'High', 'Urgent'].map((priority) => <option key={priority}>{priority}</option>)}</select></div>
        {canManageReports && <div><label className="label" htmlFor="report-assignee">Assignee</label><select id="report-assignee" className="input" value={filters.assignee} onChange={(event) => { setFilters({ ...filters, assignee: event.target.value }); setPage(1); }}><option value="">All assignees</option><option value="unassigned">Unassigned</option>{members.map((member) => <option key={member._id} value={member._id}>{member.name}</option>)}</select></div>}
        <div><label className="label" htmlFor="report-from">From</label><input id="report-from" className="input" type="date" value={filters.from} onChange={(event) => { setFilters({ ...filters, from: event.target.value }); setPage(1); }} /></div>
        <div><label className="label" htmlFor="report-to">To</label><input id="report-to" className="input" type="date" value={filters.to} onChange={(event) => { setFilters({ ...filters, to: event.target.value }); setPage(1); }} /></div>
      </section>

      {error && <ErrorMessage message={error} onRetry={() => setReloadKey((value) => value + 1)} />}
      {loading ? <Loading label="Loading reports..." /> : <>
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label={report.scope === 'personal' ? 'Tasks in your report' : 'Total tasks'} value={summary.total} detail={`${summary.completionPercent || 0}% complete`} />
          <Metric label={report.scope === 'personal' ? 'Currently assigned to you' : 'Completed'} value={report.scope === 'personal' ? report.currentlyAssigned : summary.done} detail={report.scope === 'personal' ? 'Current assignments' : `${summary.done || 0} completed`} />
          <Metric label="In progress" value={summary.inProgress} />
          <Metric label="Overdue" value={summary.overdue} detail={`${summary.unassigned || 0} unassigned`} />
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Distribution title="Task distribution by status" rows={report.statuses} />
          <Distribution title="Task distribution by priority" rows={report.priorities} />
        </div>

        {report.scope === 'personal' && <section className="glass-lg p-5">
          <h2 className="text-base font-semibold text-slate-100">Completed contributions</h2>
          {report.completedContributions.length
            ? <ul className="mt-3 divide-y divide-white/10">{report.completedContributions.map((entry) => <li key={entry._id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><Link className="text-indigo-200 hover:text-white" to={`/tasks/${entry.task?._id}`}>{entry.task?.title || 'Completed task'}</Link><time className="text-slate-500">{formatDateTime(entry.createdAt)}</time></li>)}</ul>
            : <p className="mt-2 text-sm text-slate-400">No completion history is recorded for the selected period.</p>}
        </section>}

        <section className="glass-lg p-5">
          <h2 className="text-base font-semibold text-slate-100">Project progress</h2>
          {report.projects.length ? <ul className="mt-3 grid gap-3 sm:grid-cols-2">{report.projects.map((project) => <li key={project._id} className="glass-sm p-3"><div className="flex justify-between gap-2 text-sm"><span className="truncate text-slate-200">{project.name}</span><span className="text-slate-400">{project.total ? Math.round((project.done / project.total) * 100) : 0}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-blue-400" style={{ width: `${project.total ? (project.done / project.total) * 100 : 0}%` }} /></div><p className="mt-1 text-[11px] text-slate-500">{project.done} of {project.total} tasks complete</p></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">No project tasks for these filters.</p>}
        </section>

        {report.scope !== 'personal' && <section className="glass-lg p-5">
          <h2 className="text-base font-semibold text-slate-100">Workload distribution</h2>
          {report.workload.length ? <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{report.workload.map((person) => <li key={person._id} className="glass-sm flex items-center justify-between gap-3 p-3"><span className="text-sm text-slate-200">{person.name}</span><span className="text-xs text-slate-400">{person.assigned} tasks · {person.done} complete</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">No assigned work in this report.</p>}
        </section>}

        <section className="glass-lg overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/10 p-5"><div><h2 className="font-semibold text-slate-100">{report.scope === 'personal' ? 'Your work' : 'Reported tasks'}</h2><p className="mt-1 text-xs text-slate-400">{report.totalTasks} matching records</p></div><div className="flex gap-2"><button type="button" className="btn-secondary px-3" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><button type="button" className="btn-secondary px-3" disabled={page * 20 >= report.totalTasks} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
          {!report.tasks.length ? <div className="p-5"><EmptyState title="No work matches these filters" message="Try a different date range or clear a filter." /></div> : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="text-xs text-slate-500"><tr><th className="px-5 py-3">Task</th><th className="px-5 py-3">Project</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Priority</th><th className="px-5 py-3">Assignee</th><th className="px-5 py-3">Due</th></tr></thead><tbody className="divide-y divide-white/10">{report.tasks.map((task) => <tr key={task._id}><td className="px-5 py-3"><Link to={`/tasks/${task._id}`} className="font-medium text-slate-100 hover:text-indigo-200">{task.title}</Link></td><td className="px-5 py-3 text-slate-300">{task.project?.name}</td><td className="px-5 py-3"><StatusBadge status={task.status} /></td><td className="px-5 py-3"><PriorityBadge priority={task.priority} /></td><td className="px-5 py-3 text-slate-300">{task.assignee?.name || 'Unassigned'}</td><td className="px-5 py-3 text-slate-400">{formatDate(task.dueDate)}</td></tr>)}</tbody></table></div>}
        </section>

        <section className="glass-lg p-5">
          <h2 className="font-semibold text-slate-100">Recent work history</h2>
          {report.history.length ? <ol className="mt-3 space-y-2">{report.history.map((entry) => <li key={entry._id} className="flex flex-wrap justify-between gap-2 text-sm"><span className="text-slate-300">{entry.actor?.name || 'Team member'} {entry.type.replace('_', ' ')}{entry.task?.title ? ` · ${entry.task.title}` : ''}{entry.toStatus ? ` · ${entry.toStatus}` : ''}</span><time className="text-xs text-slate-500">{formatDateTime(entry.createdAt)}</time></li>)}</ol> : <p className="mt-2 text-sm text-slate-400">No activity recorded in this period.</p>}
        </section>
      </>}
    </div>
  );
}
