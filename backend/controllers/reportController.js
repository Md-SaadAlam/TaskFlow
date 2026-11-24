const Task = require('../models/Task');
const TaskHistory = require('../models/TaskHistory');
const Project = require('../models/Project');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { getUserTaskScope } = require('../utils/access');
const { TASK_STATUSES, TASK_PRIORITIES } = require('../utils/constants');
const { startOfTodayUTC } = require('../utils/dates');
const { isValidId, queryString, validateOneOf } = require('../utils/validators');

function parseDate(value, label, endOfDay = false) {
  const text = queryString(value);
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new ApiError(400, `${label} must use YYYY-MM-DD.`);
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new ApiError(400, `${label} is not a valid date.`);
  }
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function positiveInteger(value, label, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const text = queryString(value);
  if (!text) return fallback;
  if (!/^\d+$/.test(text)) throw new ApiError(400, `${label} must be a positive integer.`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) {
    throw new ApiError(400, `${label} must be between 1 and ${maximum}.`);
  }
  return number;
}

const getReports = asyncHandler(async (req, res) => {
  const format = queryString(req.query.format);
  if (req.query.format && format !== 'csv') throw new ApiError(400, 'Format must be csv.');
  const page = positiveInteger(req.query.page, 'Page', 1);
  const limit = positiveInteger(req.query.limit, 'Limit', 20, 100);
  const requestedScope = queryString(req.query.scope);
  if (requestedScope && requestedScope !== 'personal') throw new ApiError(400, 'Scope must be personal.');
  const forcePersonal = requestedScope === 'personal';
  const { workspaceIds, manageableWorkspaceIds } = await getUserTaskScope(req.user._id);
  const requestedWorkspace = queryString(req.query.workspace);
  let selectedWorkspaceIds = workspaceIds;
  if (requestedWorkspace) {
    if (!isValidId(requestedWorkspace) || !workspaceIds.some((id) => id.toString() === requestedWorkspace)) {
      throw new ApiError(403, 'You do not have access to this workspace.');
    }
    selectedWorkspaceIds = workspaceIds.filter((id) => id.toString() === requestedWorkspace);
  }
  if (selectedWorkspaceIds.length === 0) {
    res.json({
      success: true,
      scope: 'personal',
      summary: { total: 0, done: 0, inProgress: 0, toDo: 0, inReview: 0, overdue: 0, unassigned: 0 },
      statuses: [],
      priorities: [],
      projects: [],
      workload: [],
      tasks: [],
      history: [],
      completedContributions: [],
      totalTasks: 0,
      page,
      currentUserId: req.user._id.toString(),
      currentlyAssigned: 0,
    });
    return;
  }

  const from = parseDate(req.query.from, 'Start date');
  const to = parseDate(req.query.to, 'End date', true);
  if (from && to && from >= to) throw new ApiError(400, 'Start date must not be after end date.');
  const projectId = queryString(req.query.project);
  if (projectId && !isValidId(projectId)) throw new ApiError(400, 'Invalid project id.');
  const status = queryString(req.query.status);
  if (status) validateOneOf(status, TASK_STATUSES, 'Status');
  const priority = queryString(req.query.priority);
  if (priority) validateOneOf(priority, TASK_PRIORITIES, 'Priority');
  const assignee = queryString(req.query.assignee);
  if (assignee && !isValidId(assignee) && assignee !== 'me' && assignee !== 'unassigned') throw new ApiError(400, 'Invalid assignee id.');

  const managedIds = forcePersonal
    ? []
    : selectedWorkspaceIds.filter((id) => manageableWorkspaceIds.some((managed) => managed.toString() === id.toString()));
  const personalIds = forcePersonal
    ? selectedWorkspaceIds
    : selectedWorkspaceIds.filter((id) => !manageableWorkspaceIds.some((managed) => managed.toString() === id.toString()));
  const historyFilter = {
    workspace: { $in: personalIds },
    $or: [
      { actor: req.user._id },
      { fromAssignee: req.user._id },
      { toAssignee: req.user._id },
    ],
  };
  if (from || to) historyFilter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const historicalTaskIds = personalIds.length ? await TaskHistory.distinct('task', historyFilter) : [];

  const visibility = [];
  if (managedIds.length) {
    const managedScope = { workspace: { $in: managedIds } };
    if (from || to) managedScope.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
    visibility.push(managedScope);
  }
  if (personalIds.length) {
    const personalScope = {
      workspace: { $in: personalIds },
      $or: [
        { assignee: req.user._id, ...(from || to ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) } } : {}) },
        { _id: { $in: historicalTaskIds } },
      ],
    };
    visibility.push(personalScope);
  }

  const taskFilter = { $and: [{ $or: visibility }] };
  if (projectId) taskFilter.$and.push({ project: projectId });
  if (status) taskFilter.$and.push({ status });
  if (priority) taskFilter.$and.push({ priority });
  if (assignee) {
    if (assignee !== 'me' && managedIds.length === 0) throw new ApiError(403, 'You can only view your own work report.');
    taskFilter.$and.push({ assignee: assignee === 'me' ? req.user._id : assignee === 'unassigned' ? null : assignee });
  }

  const [aggregate = {}, taskCount, tasks, currentlyAssigned] = await Promise.all([
    Task.aggregate([
      { $match: taskFilter },
      { $facet: {
        statuses: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
        priorities: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
        projects: [
          { $group: { _id: '$project', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'Done'] }, 1, 0] } } } },
          { $lookup: { from: Project.collection.name, localField: '_id', foreignField: '_id', as: 'project' } },
          { $unwind: '$project' },
          { $project: { _id: '$project._id', name: '$project.name', total: 1, done: 1 } },
          { $sort: { name: 1 } },
          { $limit: 100 },
        ],
        workload: [
          { $match: { assignee: { $ne: null } } },
          { $group: { _id: '$assignee', assigned: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'Done'] }, 1, 0] } } } },
          { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
          { $unwind: '$user' },
          { $project: { _id: '$user._id', name: '$user.name', assigned: 1, done: 1 } },
          { $sort: { assigned: -1, name: 1 } },
          { $limit: 100 },
        ],
        totals: [
          { $group: {
            _id: null,
            total: { $sum: 1 },
            overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$status', 'Done'] }, { $lt: ['$dueDate', startOfTodayUTC()] }] }, 1, 0] } },
            unassigned: { $sum: { $cond: [{ $eq: ['$assignee', null] }, 1, 0] } },
          } },
        ],
      } },
    ]),
    Task.countDocuments(taskFilter),
    Task.find(taskFilter)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('title status priority dueDate assignee project workspace createdAt updatedAt completedAt')
      .populate('project', 'name')
      .populate('assignee', 'name')
      .lean(),
    Task.countDocuments({ ...taskFilter, workspace: { $in: personalIds }, assignee: req.user._id }),
  ]);
  const value = aggregate[0] || {};
  const statuses = value.statuses || [];
  const priorities = value.priorities || [];
  const total = value.totals?.[0] || { total: 0, overdue: 0, unassigned: 0 };
  const countForStatus = (name) => statuses.find((item) => item._id === name)?.count || 0;
  const summary = {
    total: total.total,
    done: countForStatus('Done'),
    inProgress: countForStatus('In Progress'),
    toDo: countForStatus('To Do'),
    inReview: countForStatus('In Review'),
    overdue: total.overdue,
    unassigned: total.unassigned,
    completionPercent: total.total ? Math.round((countForStatus('Done') / total.total) * 100) : 0,
  };

  const historyQuery = {
    workspace: { $in: selectedWorkspaceIds },
    ...(from || to ? { createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) } } : {}),
  };
  if (personalIds.length) {
    historyQuery.$or = [
      ...(managedIds.length ? [{ workspace: { $in: managedIds } }] : []),
      {
        workspace: { $in: personalIds },
        $or: [
          { actor: req.user._id },
          { fromAssignee: req.user._id },
          { toAssignee: req.user._id },
        ],
      },
    ];
  }
  const [history, completedContributions, taskForCsv] = await Promise.all([
    TaskHistory.find(historyQuery)
      .sort({ createdAt: -1 })
      .limit(25)
      .populate('actor', 'name')
      .populate('task', 'title status')
      .lean(),
    TaskHistory.find({
      ...historyQuery,
      type: 'status_changed',
      toStatus: 'Done',
    }).sort({ createdAt: -1 }).limit(25).populate('task', 'title project').lean(),
    format === 'csv'
      ? Task.find(taskFilter).sort({ updatedAt: -1 }).limit(500).populate('project', 'name').populate('assignee', 'name').lean()
      : [],
  ]);

  if (format === 'csv') {
    const lines = [
      ['Task', 'Project', 'Status', 'Priority', 'Assignee', 'Due date', 'Updated'].map(csvCell).join(','),
      ...taskForCsv.map((task) => [
        task.title, task.project?.name, task.status, task.priority, task.assignee?.name,
        task.dueDate?.toISOString().slice(0, 10), task.updatedAt?.toISOString(),
      ].map(csvCell).join(',')),
    ];
    res.type('text/csv').set('Content-Disposition', 'attachment; filename="teamsync-report.csv"').send(lines.join('\r\n'));
    return;
  }
  res.json({
    success: true,
    scope: managedIds.length ? 'team' : 'personal',
    summary,
    statuses,
    priorities,
    projects: value.projects || [],
    workload: managedIds.length
      ? value.workload || []
      : (value.workload || []).filter((person) => person._id.toString() === req.user._id.toString()),
    tasks,
    totalTasks: taskCount,
    page,
    history,
    completedContributions,
    currentUserId: req.user._id.toString(),
    currentlyAssigned,
  });
});

module.exports = { getReports };
