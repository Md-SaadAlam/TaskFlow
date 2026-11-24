const Project = require('../models/Project');
const Task = require('../models/Task');
const Activity = require('../models/Activity');
const TaskHistory = require('../models/TaskHistory');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { withProgress } = require('../utils/progress');
const { startOfTodayUTC } = require('../utils/dates');
const { getUserWorkspaceIds, getUserTaskScope, getWorkspaceForUser } = require('../utils/access');
const { isValidId, queryString } = require('../utils/validators');

// GET /api/workspaces/:workspaceId/analytics/task-report
const getWorkspaceTaskReport = asyncHandler(async (req, res) => {
  const { workspace, role } = await getWorkspaceForUser(req.params.workspaceId, req.user._id);
  const today = startOfTodayUTC();
  const weekStart = new Date(today);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const weekEnd = new Date(today);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 1);
  const taskMatch = role === 'owner' || role === 'admin'
    ? { workspace: workspace._id }
    : { workspace: workspace._id, assignee: req.user._id };

  const [report] = await Task.aggregate([
    { $match: taskMatch },
    { $facet: {
      statuses: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      overdue: [{ $match: { status: { $ne: 'Done' }, dueDate: { $type: 'date', $lt: today } } }, { $count: 'count' }],
    } },
  ]);
  const last7DaysRows = await TaskHistory.aggregate([
    { $match: {
      workspace: workspace._id,
      type: 'status_changed',
      toStatus: 'Done',
      createdAt: { $gte: weekStart, $lt: weekEnd },
      ...(role === 'owner' || role === 'admin' ? {} : { $or: [{ actor: req.user._id }, { toAssignee: req.user._id }] }),
    } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, completed: { $sum: 1 } } },
  ]);

  const counts = { 'To Do': 0, 'In Progress': 0, 'In Review': 0, Done: 0 };
  (report?.statuses || []).forEach(({ _id, count }) => { counts[_id] = count; });
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const completedByDay = Object.fromEntries(last7DaysRows.map((row) => [row._id, row.completed]));
  const last7Days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setUTCDate(day.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    return { date, completed: completedByDay[date] || 0 };
  });

  res.json({ success: true, report: {
    total,
    done: counts.Done,
    inProgress: counts['In Progress'],
    todo: counts['To Do'],
    overdue: report?.overdue?.[0]?.count || 0,
    completionPercent: total === 0 ? 0 : Math.round((counts.Done / total) * 100),
    last7Days,
  } });
});

// GET /api/dashboard   (optional ?workspace=<id> to look at a single workspace)
// Every number is calculated from the database - nothing is hardcoded.
const getDashboard = asyncHandler(async (req, res) => {
  let workspaceIds = await getUserWorkspaceIds(req.user._id);

  const workspaceParam = queryString(req.query.workspace);
  if (workspaceParam) {
    if (!isValidId(workspaceParam) || !workspaceIds.some((id) => id.toString() === workspaceParam)) {
      throw new ApiError(403, 'You do not have access to this workspace.');
    }
    workspaceIds = workspaceIds.filter((id) => id.toString() === workspaceParam);
  }

  const today = startOfTodayUTC();
  const weekStart = new Date(today);
  weekStart.setUTCDate(weekStart.getUTCDate() - 6);
  const weekEnd = new Date(today);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 1);
  const requestedScope = queryString(req.query.scope);
  if (requestedScope && requestedScope !== 'personal') throw new ApiError(400, 'Scope must be personal.');
  const { taskFilter, manageableWorkspaceIds } = await getUserTaskScope(req.user._id);
  const forcePersonal = requestedScope === 'personal';
  const managedIds = forcePersonal ? [] : workspaceIds.filter((id) => manageableWorkspaceIds.some((managed) => managed.toString() === id.toString()));
  const personalIds = forcePersonal
    ? workspaceIds
    : workspaceIds.filter((id) => !manageableWorkspaceIds.some((managed) => managed.toString() === id.toString()));
  const taskScope = forcePersonal
    ? { workspace: { $in: workspaceIds }, assignee: req.user._id }
    : { $and: [taskFilter, { workspace: { $in: workspaceIds } }] };
  const personalTaskIds = personalIds.length
    ? await Task.distinct('_id', { workspace: { $in: personalIds }, assignee: req.user._id })
    : [];
  const personalProjectIds = personalIds.length
    ? await Task.distinct('project', { workspace: { $in: personalIds }, assignee: req.user._id })
    : [];
  const projectScope = {
    $or: [
      ...(managedIds.length ? [{ workspace: { $in: managedIds } }] : []),
      ...(personalProjectIds.length ? [{ _id: { $in: personalProjectIds } }] : []),
    ],
  };
  const activityScope = {
    $or: [
      ...(managedIds.length ? [{ workspace: { $in: managedIds } }] : []),
      ...(personalTaskIds.length ? [{ task: { $in: personalTaskIds } }] : []),
    ],
  };

  const [totalProjects, statusRows, overdue, assignedToMe, recentProjects, upcoming, overdueTasks, dueTodayTasks, completionRows, recentActivity] = await Promise.all([
    Project.countDocuments(projectScope),
    Task.aggregate([
      { $match: taskScope },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Task.countDocuments({ ...taskScope, status: { $ne: 'Done' }, dueDate: { $lt: today } }),
    Task.countDocuments({ ...taskScope, status: { $ne: 'Done' }, assignee: req.user._id }),
    Project.find(projectScope).sort({ updatedAt: -1 }).limit(5).populate('workspace', 'name'),
    Task.find({ ...taskScope, status: { $ne: 'Done' }, dueDate: { $gte: today } })
      .sort({ dueDate: 1 }).limit(5).populate('project', 'name').populate('assignee', 'name'),
    Task.find({ ...taskScope, status: { $ne: 'Done' }, dueDate: { $lt: today } })
      .sort({ dueDate: 1 }).limit(5).populate('project', 'name').populate('assignee', 'name'),
    Task.find({ ...taskScope, status: { $ne: 'Done' }, dueDate: { $gte: today, $lt: weekEnd } })
      .sort({ dueDate: 1 }).limit(8).populate('project', 'name').populate('assignee', 'name'),
    TaskHistory.aggregate([
      { $match: {
        workspace: { $in: workspaceIds },
        type: 'status_changed',
        toStatus: 'Done',
        createdAt: { $gte: weekStart, $lt: weekEnd },
        $or: [
          ...(managedIds.length ? [{ workspace: { $in: managedIds } }] : []),
          ...(personalIds.length ? [{ workspace: { $in: personalIds }, $or: [{ actor: req.user._id }, { toAssignee: req.user._id }] }] : []),
        ],
      } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, count: { $sum: 1 } } },
    ]),
    Activity.find({ $and: [{ workspace: { $in: workspaceIds } }, activityScope] })
      .sort({ createdAt: -1 }).limit(6)
      .populate('user', 'name').populate('project', 'name').populate('task', 'title'),
  ]);

  const completionByDate = Object.fromEntries(completionRows.map((row) => [row._id, row.count]));
  const weeklyCompletions = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(weekStart);
    day.setUTCDate(day.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    return { date, count: completionByDate[date] || 0 };
  });

  const counts = { 'To Do': 0, 'In Progress': 0, 'In Review': 0, Done: 0 };
  statusRows.forEach((row) => { counts[row._id] = row.count; });
  const totalTasks = Object.values(counts).reduce((sum, n) => sum + n, 0);

  res.json({
    success: true,
    stats: {
      totalProjects,
      totalTasks,
      todo: counts['To Do'],
      inProgress: counts['In Progress'],
      inReview: counts['In Review'],
      done: counts.Done,
      overdue,
      assignedToMe,
      completionPercent: totalTasks === 0 ? 0 : Math.round((counts.Done / totalTasks) * 100),
      completedThisWeek: weeklyCompletions.reduce((total, day) => total + day.count, 0),
    },
    recentProjects: await withProgress(recentProjects, taskScope),
    upcomingDeadlines: upcoming,
    overdueTasks,
    dueTodayTasks: dueTodayTasks.filter((task) => task.dueDate < new Date(today.getTime() + 86400000)),
    weeklyCompletions,
    recentActivity,
    isPersonal: managedIds.length === 0,
  });
});

module.exports = { getDashboard, getWorkspaceTaskReport };
