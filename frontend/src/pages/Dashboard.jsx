import { memo, useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { dashboardApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import ProgressBar from '../components/ProgressBar';
import { PriorityBadge, StatusBadge } from '../components/Badges';
import TaskAnalyticsChart from '../components/dashboard/TaskAnalyticsChart';
import Avatar from '../components/Avatar';
import { formatDate, formatDateTime } from '../utils/format';

function StatCard({ label, value, tone, marker, detail }) {
  return <article className="glass-sm dashboard-stat">
    <div className="dashboard-stat-top"><span className={`dashboard-stat-marker ${tone}`}>{marker}</span><span className="dashboard-stat-label">{label}</span></div>
    <strong>{value}</strong>
    {detail && <span className="dashboard-stat-detail">{detail}</span>}
  </article>;
}

function relativeTime(value) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const units = [['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

const TaskList = memo(function TaskList({ tasks, emptyText }) {
  if (!tasks.length) return <p className="dashboard-empty-copy">{emptyText}</p>;
  return <ul className="dashboard-task-list">
    {tasks.map((task) => (
      <li key={task._id}>
        <div className="min-w-0 flex-1">
          <Link to={`/tasks/${task._id}`} className="dashboard-task-title">{task.title}</Link>
          <div className="dashboard-task-meta"><span>{task.project?.name || 'Project'}</span><span>Due {formatDate(task.dueDate)}</span>{task.assignee?.name && <span>{task.assignee.name}</span>}</div>
        </div>
        <PriorityBadge priority={task.priority} />
      </li>
    ))}
  </ul>;
});

export default function Dashboard() {
  const { user } = useAuth();
  const location = useLocation();
  const forcePersonal = location.pathname === '/my-work';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await dashboardApi.get(forcePersonal ? { scope: 'personal' } : undefined));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [forcePersonal]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Loading label="Loading your dashboard..." />;
  if (error) return <ErrorMessage message={error} onRetry={load} />;

  const { stats, recentProjects, upcomingDeadlines, overdueTasks, weeklyCompletions, recentActivity = [] } = data;
  const personalView = forcePersonal || data.isPersonal;
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return <div className="dashboard-page">
    <header className="dashboard-hero">
      <div>
        <p className="dashboard-eyebrow">{user?.accountType === 'company' ? user.companyName : 'TEAMSYNC WORKSPACE'}</p>
        <h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, {firstName}<span className="dashboard-greeting-dot">.</span></h1>
        <p className="dashboard-hero-subtitle">{personalView ? (stats.assignedToMe === 0 ? 'No tasks are currently assigned to you. Your Team Lead can add work when it is ready.' : `You have ${stats.assignedToMe} open task${stats.assignedToMe === 1 ? '' : 's'} assigned to you.`) : (stats.assignedToMe === 0 ? 'You’re clear for now. Here’s what’s moving across your team.' : `You have ${stats.assignedToMe} open task${stats.assignedToMe === 1 ? '' : 's'} assigned to you. Here’s the team’s latest.`)}</p>
      </div>
      <div className="dashboard-date"><span className="dashboard-date-mark" aria-hidden="true">◷</span><time>{today}</time></div>
    </header>

    <section className="dashboard-stats" aria-label="Task summary">
      <StatCard label={personalView ? 'My tasks' : 'All tasks'} value={stats.totalTasks} tone="mint" marker="◫" detail={`${stats.totalProjects} projects in your workspaces`} />
      <StatCard label={personalView ? 'My completed' : 'Completed'} value={stats.done} tone="green" marker="✓" detail={`${stats.completionPercent}% ${personalView ? 'of your tasks' : 'of all tasks'}`} />
      <StatCard label="In progress" value={stats.inProgress} tone="blue" marker="↗" />
      <StatCard label="To do / review" value={stats.todo + stats.inReview} tone="violet" marker="○" detail={`${stats.todo} to do · ${stats.inReview} in review`} />
      <StatCard label="Overdue" value={stats.overdue} tone="rose" marker="!" detail={stats.overdue ? 'Needs attention' : 'All clear'} />
    </section>

    <section className="glass-lg dashboard-analytics" aria-labelledby="analytics-title">
      <div className="dashboard-section-head">
        <div><p className="dashboard-eyebrow">WORK OVERVIEW</p><h2 id="analytics-title">Task analytics</h2><p>Completed tasks over the last seven days, across your workspaces.</p></div>
        <div className="dashboard-completion"><strong>{stats.completionPercent}<small>%</small></strong><span>overall completion</span></div>
      </div>
      <div className="dashboard-chart-legend"><span><i /> Tasks completed</span><span className="dashboard-chart-period">Last 7 days</span></div>
      <TaskAnalyticsChart days={weeklyCompletions} />
    </section>

    <div className="dashboard-lower-grid">
      <section className="glass-lg dashboard-panel" aria-labelledby="deadlines-title">
        <div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">COMING UP</p><h2 id="deadlines-title">Upcoming deadlines</h2></div><Link to="/projects" className="dashboard-text-link">View projects <span aria-hidden="true">↗</span></Link></div>
        <TaskList tasks={upcomingDeadlines} emptyText="No upcoming deadlines. Tasks with due dates will appear here." />
        {overdueTasks.length > 0 && <div className="dashboard-overdue"><div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">NEEDS ATTENTION</p><h3>Overdue</h3></div><span className="dashboard-overdue-count">{stats.overdue}</span></div><TaskList tasks={overdueTasks} emptyText="No overdue tasks." /></div>}
      </section>

      <div className="dashboard-right-stack">
        <section className="glass-lg dashboard-panel" aria-labelledby="projects-title">
          <div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">TEAM MOMENTUM</p><h2 id="projects-title">Active projects</h2></div><Link to="/projects" className="dashboard-text-link">All projects <span aria-hidden="true">↗</span></Link></div>
          {recentProjects.length ? <ul className="dashboard-project-list">{recentProjects.map((project) => <li key={project._id}><div className="dashboard-project-top"><div className="min-w-0"><Link to={`/projects/${project._id}`} className="dashboard-task-title">{project.name}</Link><p>{project.workspace?.name}</p></div><span>{project.progress.percent}%</span></div><ProgressBar percent={project.progress.percent} /></li>)}</ul> : <p className="dashboard-empty-copy">Projects you can access will appear here.</p>}
        </section>

        <section className="glass-lg dashboard-panel" aria-labelledby="activity-title">
          <div className="dashboard-panel-head"><div><p className="dashboard-eyebrow">LATEST UPDATES</p><h2 id="activity-title">Recent activity</h2></div></div>
          {recentActivity.length ? <ol className="dashboard-activity-list">{recentActivity.map((item) => <li key={item._id}><Avatar name={item.user?.name || 'Team member'} size="h-8 w-8 text-[10px]" /><div className="min-w-0"><p><b>{item.user?.name || 'Team member'}</b> {item.message}</p><time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>{relativeTime(item.createdAt)}{item.project?.name ? ` · ${item.project.name}` : ''}</time></div>{item.task?.status && <StatusBadge status={item.task.status} />}</li>)}</ol> : <p className="dashboard-empty-copy">Team updates will appear as work progresses.</p>}
        </section>
      </div>
    </div>
  </div>;
}
