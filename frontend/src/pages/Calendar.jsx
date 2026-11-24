import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { calendarApi, projectApi, taskApi, workspaceApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { TASK_PRIORITIES, TASK_STATUSES } from '../utils/constants';
import { formatDate } from '../utils/format';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icons';
import Modal from '../components/Modal';
import TaskForm from '../components/TaskForm';

const VIEWS = ['month', 'week', 'day', 'agenda'];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function parseIsoDate(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(date, amount) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
}

function addMonths(date, amount) {
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1));
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return result;
}

function rangeFor(view, selected) {
  if (view === 'day') return [selected, selected];
  if (view === 'week') {
    const start = addDays(selected, -selected.getUTCDay());
    return [start, addDays(start, 6)];
  }
  if (view === 'month') {
    const first = new Date(Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth(), 1));
    const start = addDays(first, -first.getUTCDay());
    return [start, addDays(start, 41)];
  }
  return [selected, addDays(selected, 30)];
}

function eventTone(task) {
  if (task.status === 'Done') return 'calendar-event-done';
  if (task.dueDate && new Date(task.dueDate) < new Date(`${isoDate(new Date())}T00:00:00Z`)) return 'calendar-event-overdue';
  if (task.priority === 'Urgent' || task.priority === 'High') return 'calendar-event-priority';
  return 'calendar-event-upcoming';
}

export default function Calendar() {
  const navigate = useNavigate();
  const [date, setDate] = useState(isoDate(new Date()));
  const [view, setView] = useState('month');
  const [projects, setProjects] = useState([]);
  const [workspaceRoles, setWorkspaceRoles] = useState({});
  const [members, setMembers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [filters, setFilters] = useState({ project: '', status: '', priority: '', assignee: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [createDate, setCreateDate] = useState('');
  const [createProject, setCreateProject] = useState('');
  const [createMembers, setCreateMembers] = useState([]);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedDate = useMemo(() => parseIsoDate(date), [date]);
  const [rangeStart, rangeEnd] = rangeFor(view, selectedDate);
  const roleByWorkspace = useMemo(() => workspaceRoles, [workspaceRoles]);
  const managedProjects = projects.filter((project) => roleByWorkspace[project.workspace?._id || project.workspace]);
  const canCreateTask = managedProjects.length > 0;
  const eventsByDate = useMemo(() => {
    const grouped = {};
    tasks.forEach((task) => {
      const key = isoDate(new Date(task.dueDate));
      (grouped[key] ||= []).push(task);
    });
    return grouped;
  }, [tasks]);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const [projectData, workspaceData] = await Promise.all([projectApi.list(), workspaceApi.list()]);
        if (!active) return;
        setProjects(projectData.projects);
        const roles = Object.fromEntries(workspaceData.workspaces.map((workspace) => [workspace._id, workspace.canManageTasks]));
        setWorkspaceRoles(roles);
        const managerWorkspaces = workspaceData.workspaces.filter((workspace) => workspace.canManageTasks);
        const workspaceDetails = await Promise.all(managerWorkspaces.map((workspace) => workspaceApi.get(workspace._id)));
        if (active) {
          const allMembers = workspaceDetails.flatMap((item) => item.members);
          setMembers([...new Map(allMembers.map((member) => [member._id, member])).values()]);
          const project = projectData.projects.find((item) => roles[item.workspace?._id || item.workspace]);
          if (project) setCreateProject(project._id);
        }
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      }
    }
    loadOptions();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    calendarApi.list({
      from: isoDate(rangeStart),
      to: isoDate(rangeEnd),
      ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
    }).then((data) => {
      if (active) setTasks(data.tasks);
    }).catch((requestError) => {
      if (active) setError(getErrorMessage(requestError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [rangeStart.getTime(), rangeEnd.getTime(), filters, reloadKey]);

  function movePeriod(direction) {
    if (view === 'month') {
      setDate(isoDate(addMonths(selectedDate, direction)));
      return;
    }
    const offset = view === 'day' ? 1 : view === 'week' ? 7 : view === 'agenda' ? 30 : 30;
    setDate(isoDate(addDays(selectedDate, direction * offset)));
  }

  async function handleDrop(event, targetDate) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData('text/plain');
    const task = tasks.find((item) => item._id === taskId);
    if (!task || !roleByWorkspace[task.workspace] || isoDate(new Date(task.dueDate)) === targetDate) return;
    if (!window.confirm(`Move "${task.title}" deadline to ${targetDate}?`)) return;
    try {
      await taskApi.update(task._id, { dueDate: targetDate });
      setNotice(`Deadline updated for "${task.title}".`);
      setReloadKey((key) => key + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  async function showCreateTask(targetDate) {
    setCreateDate(targetDate);
    setFormError('');
    if (createProject) {
      try {
        const data = await projectApi.get(createProject);
        setCreateMembers(data.members);
      } catch (requestError) {
        setFormError(getErrorMessage(requestError));
      }
    }
  }

  async function handleCreateTask(values) {
    setBusy(true);
    setFormError('');
    try {
      await taskApi.create({ ...values, project: createProject, dueDate: createDate });
      setCreateDate('');
      setReloadKey((key) => key + 1);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function changeProject(projectId) {
    setCreateProject(projectId);
    try {
      const data = await projectApi.get(projectId);
      setCreateMembers(data.members);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    }
  }

  function renderEvent(task) {
    const canManage = Boolean(roleByWorkspace[task.workspace]);
    return (
      <button
        key={task._id}
        type="button"
        draggable={canManage}
        onDragStart={(event) => event.dataTransfer.setData('text/plain', task._id)}
        onClick={() => navigate(`/tasks/${task._id}`)}
        className={`calendar-event ${eventTone(task)}`}
        title={`${task.title} · ${task.project?.name || 'Project'} · ${task.status} · ${task.priority}`}
      >
        <span className="block truncate font-medium">{task.title}</span>
        <span className="block truncate text-[10px] opacity-75">{task.project?.name || 'Project'} · {task.assignee?.name || 'Unassigned'}</span>
      </button>
    );
  }

  function renderDay(day, compact = false) {
    const key = isoDate(day);
    const dayTasks = eventsByDate[key] || [];
    const today = key === isoDate(new Date());
    return (
      <div
        key={key}
        className={`calendar-day ${today ? 'calendar-day-today' : ''}`}
        onDragOver={(event) => { if (canCreateTask) event.preventDefault(); }}
        onDrop={(event) => handleDrop(event, key)}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className={`text-xs font-semibold ${today ? 'text-indigo-200' : 'text-slate-400'}`}>{day.toLocaleDateString(undefined, { weekday: compact ? undefined : 'short', day: 'numeric', timeZone: 'UTC' })}</span>
          {canCreateTask && <button type="button" className="calendar-add" aria-label={`Add task due ${key}`} onClick={() => showCreateTask(key)}><Icon name="plus" className="h-3.5 w-3.5" /></button>}
        </div>
        <div className="space-y-1">
          {dayTasks.slice(0, view === 'month' ? 3 : dayTasks.length).map(renderEvent)}
          {view === 'month' && dayTasks.length > 3 && <p className="px-1 text-[10px] text-slate-400">+{dayTasks.length - 3} more</p>}
        </div>
      </div>
    );
  }

  const periodLabel = view === 'month'
    ? selectedDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : view === 'day'
      ? selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
      : `${isoDate(rangeStart)} – ${isoDate(rangeEnd)}`;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="dashboard-eyebrow">DEADLINES & MILESTONES</p><h1 className="page-title">Calendar</h1><p className="mt-1 text-sm text-slate-400">Your authorized task deadlines, shown in UTC calendar dates.</p></div>
        {canCreateTask && <Link className="btn-secondary inline-flex" to="/projects">Open projects</Link>}
      </header>

      <section className="glass-lg space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2"><button type="button" className="btn-secondary" onClick={() => movePeriod(-1)} aria-label="Previous period">‹</button><button type="button" className="btn-secondary" onClick={() => setDate(isoDate(new Date()))}>Today</button><button type="button" className="btn-secondary" onClick={() => movePeriod(1)} aria-label="Next period">›</button><h2 className="ml-2 text-sm font-semibold text-slate-100 sm:text-base">{periodLabel}</h2></div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="calendar-date" className="sr-only">Choose date</label><input id="calendar-date" className="input w-36" type="date" value={date} onChange={(event) => event.target.value && setDate(event.target.value)} />
            <div className="flex rounded-xl border border-white/10 bg-white/[0.03] p-1" role="group" aria-label="Calendar view">
              {VIEWS.map((name) => <button key={name} type="button" onClick={() => setView(name)} className={`rounded-lg px-2.5 py-1.5 text-xs capitalize ${view === name ? 'bg-violet-400/20 text-violet-100' : 'text-slate-400 hover:text-white'}`}>{name}</button>)}
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <select aria-label="Filter by project" className="input" value={filters.project} onChange={(event) => setFilters({ ...filters, project: event.target.value })}><option value="">All projects</option>{projects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select>
          <select aria-label="Filter by status" className="input" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option>{TASK_STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
          <select aria-label="Filter by priority" className="input" value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">All priorities</option>{TASK_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select>
          <select aria-label="Filter by assignee" className="input" value={filters.assignee} onChange={(event) => setFilters({ ...filters, assignee: event.target.value })}><option value="">All authorized assignments</option><option value="me">My assignments</option>{canCreateTask && <option value="unassigned">Unassigned</option>}{canCreateTask && members.map((member) => <option key={member._id} value={member._id}>{member.name}</option>)}</select>
        </div>
        {notice && <p role="status" className="text-sm text-emerald-200">{notice}</p>}
        {error && <ErrorMessage message={error} onRetry={() => setReloadKey((key) => key + 1)} />}
        {loading && <Loading label="Loading calendar tasks..." />}
        {!loading && !error && tasks.length === 0 && <p className="text-sm text-slate-400">No deadlines in this period. Tasks with due dates will appear here.</p>}
        {!loading && !error && view === 'month' && <div className="calendar-scroll"><div className="calendar-grid">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((weekday) => <div key={weekday} className="calendar-weekday">{weekday}</div>)}{Array.from({ length: 42 }, (_, index) => renderDay(addDays(rangeStart, index)))}</div></div>}
        {!loading && !error && view === 'agenda' && (tasks.length
          ? <div className="space-y-2">{tasks.map((task) => <div key={task._id} className="glass-sm flex flex-wrap items-center justify-between gap-3 p-3"><div className="min-w-0 flex-1">{renderEvent(task)}</div><span className="text-xs text-slate-400">{formatDate(task.dueDate)}</span></div>)}</div>
          : <EmptyState title="No upcoming deadlines" message="Tasks with due dates will appear in this agenda." />)}
        {!loading && !error && view !== 'month' && view !== 'agenda' && <div className={`grid gap-3 ${view === 'day' ? '' : 'md:grid-cols-2 xl:grid-cols-7'}`}>{Array.from({ length: view === 'day' ? 1 : 7 }, (_, index) => renderDay(addDays(rangeStart, index)))}</div>}
      </section>

      {createDate && <Modal title={`New task due ${createDate}`} onClose={() => setCreateDate('')} wide>
        <div className="mb-4"><label className="label" htmlFor="calendar-create-project">Project</label><select id="calendar-create-project" className="input" value={createProject} onChange={(event) => changeProject(event.target.value)}>{managedProjects.map((project) => <option key={project._id} value={project._id}>{project.name}</option>)}</select></div>
        <TaskForm task={{ dueDate: createDate }} members={createMembers} onSubmit={handleCreateTask} onCancel={() => setCreateDate('')} submitting={busy} error={formError} />
      </Modal>}
    </div>
  );
}
