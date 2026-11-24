import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dashboardApi, notificationApi, projectApi, reportApi, taskApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { TASK_PRIORITIES, TASK_STATUSES } from '../utils/constants';
import { formatDate, formatDateTime } from '../utils/format';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import { PriorityBadge, StatusBadge } from '../components/Badges';

function WorkMetric({ label, value, tone = '' }) {
  return <article className={`glass-sm report-metric ${tone}`}><span>{label}</span><strong>{value ?? 0}</strong></article>;
}

export default function MyWork() {
  const [summary, setSummary] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [workedProjects, setWorkedProjects] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [filters, setFilters] = useState({ status: '', priority: '', due: '', project: '' });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [error, setError] = useState('');
  const [tasksError, setTasksError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tasksReloadKey, setTasksReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      dashboardApi.get({ scope: 'personal' }),
      projectApi.list(),
      reportApi.list({ scope: 'personal', limit: 5 }),
      notificationApi.list({ limit: 5 }),
    ]).then(([dashboard, projectData, report, notificationData]) => {
      if (!active) return;
      setSummary(dashboard);
      setProjects(projectData.projects);
      setCompleted(report.completedContributions);
      setWorkedProjects(report.projects);
      setNotifications(notificationData.notifications);
    }).catch((requestError) => {
      if (active) setError(getErrorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    setTasksLoading(true);
    setTasksError('');
    const params = {
      assignee: 'me',
      page,
      limit: 12,
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    };
    taskApi.list(params).then((data) => {
      if (active) {
        setTasks(data.tasks);
        setPages(data.pages);
        setTotal(data.total);
      }
    }).catch((requestError) => {
      if (active) setTasksError(getErrorMessage(requestError));
    }).finally(() => {
      if (active) setTasksLoading(false);
    });
    return () => { active = false; };
  }, [filters, page, tasksReloadKey]);

  function changeFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  if (loading) return <Loading label="Loading your work..." />;
  if (error) return <ErrorMessage message={error} onRetry={() => setReloadKey((value) => value + 1)} />;

  const stats = summary?.stats || {};
  const firstName = summary?.user?.name?.split(/\s+/)[0] || 'there';

  return (
    <div className="space-y-6">
      <header><p className="dashboard-eyebrow">YOUR RESPONSIBILITIES</p><h1 className="page-title">My Work</h1><p className="mt-1 text-sm text-slate-400">Welcome back, {firstName}. This view is limited to your assignments and recorded contributions.</p></header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <WorkMetric label="Open assigned tasks" value={stats.assignedToMe} />
        <WorkMetric label="Currently completed" value={stats.done} />
        <WorkMetric label="In progress" value={stats.inProgress} />
        <WorkMetric label="Overdue" value={stats.overdue} />
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="glass-lg p-5"><div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">DUE TODAY</p><h2 className="text-base font-semibold text-slate-100">Today's tasks</h2></div></div>
          {summary.dueTodayTasks?.length ? <ul className="mt-3 space-y-2">{summary.dueTodayTasks.map((task) => <li key={task._id} className="glass-sm flex items-center justify-between gap-3 p-3"><Link to={`/tasks/${task._id}`} className="truncate text-sm font-medium text-slate-100 hover:text-indigo-200">{task.title}</Link><StatusBadge status={task.status} /></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">Nothing is due today.</p>}
        </section>
        <section className="glass-lg p-5"><div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">COMING UP</p><h2 className="text-base font-semibold text-slate-100">Upcoming deadlines</h2></div></div>
          {summary.upcomingDeadlines?.length ? <ul className="mt-3 space-y-2">{summary.upcomingDeadlines.map((task) => <li key={task._id} className="glass-sm flex flex-wrap items-center justify-between gap-3 p-3"><Link to={`/tasks/${task._id}`} className="truncate text-sm font-medium text-slate-100 hover:text-indigo-200">{task.title}</Link><span className="text-xs text-slate-400">{formatDate(task.dueDate)}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">No upcoming deadlines.</p>}
        </section>
      </div>

      {summary.overdueTasks?.length > 0 && <section className="glass-lg border border-rose-300/15 p-5"><div className="flex items-center justify-between"><div><p className="dashboard-eyebrow">NEEDS ATTENTION</p><h2 className="text-base font-semibold text-slate-100">Overdue tasks</h2></div><span className="text-sm font-semibold text-rose-200">{summary.overdueTasks.length}</span></div><ul className="mt-3 space-y-2">{summary.overdueTasks.map((task) => <li key={task._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300/10 bg-rose-300/[0.03] p-3"><Link to={`/tasks/${task._id}`} className="text-sm font-medium text-slate-100 hover:text-rose-200">{task.title}</Link><span className="text-xs text-rose-200">{formatDate(task.dueDate)}</span></li>)}</ul></section>}

      <section className="glass-lg overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 p-5"><div><p className="dashboard-eyebrow">ASSIGNED TO YOU</p><h2 className="text-base font-semibold text-slate-100">Your tasks</h2><p className="mt-1 text-xs text-slate-400">{total} matching task{total === 1 ? '' : 's'}</p></div>
          <div className="grid w-full gap-2 sm:grid-cols-2 lg:w-auto lg:grid-cols-4">
            <select aria-label="Filter by status" className="input" value={filters.status} onChange={(event) => changeFilter('status', event.target.value)}><option value="">All statuses</option>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
            <select aria-label="Filter by priority" className="input" value={filters.priority} onChange={(event) => changeFilter('priority', event.target.value)}><option value="">All priorities</option>{TASK_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select>
            <select aria-label="Filter by due date" className="input" value={filters.due} onChange={(event) => changeFilter('due', event.target.value)}><option value="">Any due date</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="week">Next 7 days</option><option value="none">No due date</option></select>
            <select aria-label="Filter by project" className="input" value={filters.project} onChange={(event) => changeFilter('project', event.target.value)}><option value="">All projects</option>{projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select>
          </div>
        </div>
        {tasksError && <div className="p-5"><ErrorMessage message={tasksError} onRetry={() => setTasksReloadKey((value) => value + 1)} /></div>}
        {tasksLoading ? <div className="p-5"><Loading label="Loading your tasks..." /></div> : !tasksError && !tasks.length
          ? <div className="p-5"><EmptyState title={total ? 'No tasks match these filters' : 'No tasks are assigned to you'} message={total ? 'Clear a filter or choose another value.' : 'Your Team Lead can assign work when it is ready.'} /></div>
          : <div className="divide-y divide-white/10">{tasks.map((task) => <article key={task._id} className="flex flex-wrap items-center gap-3 p-4 sm:px-5"><div className="min-w-0 flex-1"><Link to={`/tasks/${task._id}`} className="font-medium text-slate-100 hover:text-indigo-200">{task.title}</Link><p className="mt-1 text-xs text-slate-500"><Link to={`/projects/${task.project?._id}`} className="hover:text-indigo-200">{task.project?.name || 'Project'}</Link> · Due {formatDate(task.dueDate)}</p></div><StatusBadge status={task.status} /><PriorityBadge priority={task.priority} /></article>)}</div>}
        {!tasksLoading && pages > 1 && <div className="flex items-center justify-between border-t border-white/10 p-4 text-xs text-slate-400"><span>Page {page} of {pages}</span><div className="flex gap-2"><button type="button" className="btn-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><button type="button" className="btn-secondary px-3 py-1.5" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="glass-lg p-5"><h2 className="text-base font-semibold text-slate-100">Projects you have worked on</h2>{workedProjects.length ? <ul className="mt-3 space-y-2">{workedProjects.map((project) => <li key={project._id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3"><span className="truncate text-sm text-slate-200">{project.name}</span><span className="text-xs text-slate-400">{project.done}/{project.total} completed</span></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">Projects will appear as work is assigned or recorded.</p>}</section>
        <section className="glass-lg p-5"><h2 className="text-base font-semibold text-slate-100">Recently completed contributions</h2>{completed.length ? <ul className="mt-3 divide-y divide-white/10">{completed.map((entry) => <li key={entry._id} className="flex flex-wrap items-center justify-between gap-2 py-3"><Link to={`/tasks/${entry.task?._id}`} className="text-sm text-indigo-200 hover:text-white">{entry.task?.title || 'Completed task'}</Link><time className="text-xs text-slate-500">{formatDateTime(entry.createdAt)}</time></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">Completed contributions will appear as work history is recorded.</p>}</section>
        <section className="glass-lg p-5"><div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold text-slate-100">Recent notifications</h2><Link to="/notifications" className="text-xs text-indigo-200 hover:text-white">View all</Link></div>{notifications.length ? <ul className="mt-3 space-y-2">{notifications.map((item) => <li key={item._id} className="rounded-xl border border-white/10 p-3"><p className="text-sm font-medium text-slate-100">{item.title}</p><p className="mt-1 text-xs text-slate-400">{item.message}</p></li>)}</ul> : <p className="mt-2 text-sm text-slate-400">Relevant updates will appear here.</p>}</section>
      </div>
    </div>
  );
}
