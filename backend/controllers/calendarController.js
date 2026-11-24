const Task = require('../models/Task');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { getProjectForUser, getUserTaskScope } = require('../utils/access');
const { TASK_STATUSES, TASK_PRIORITIES } = require('../utils/constants');
const { isValidId, queryString, validateOneOf } = require('../utils/validators');

function parseCalendarDate(value, label) {
  const text = queryString(value);
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new ApiError(400, `${label} must use YYYY-MM-DD.`);
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new ApiError(400, `${label} is not a valid date.`);
  }
  return date;
}

const listCalendarTasks = asyncHandler(async (req, res) => {
  const { taskFilter } = await getUserTaskScope(req.user._id);
  const filter = { ...taskFilter, dueDate: { $type: 'date' } };
  const from = parseCalendarDate(req.query.from, 'Start date');
  const to = parseCalendarDate(req.query.to, 'End date');
  if (from && to && from > to) throw new ApiError(400, 'Start date must not be after end date.');
  if (from || to) {
    if (from) filter.dueDate.$gte = from;
    if (to) {
      const endExclusive = new Date(to);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      filter.dueDate.$lt = endExclusive;
    }
  }

  const project = queryString(req.query.project);
  if (project) {
    if (!isValidId(project)) throw new ApiError(400, 'Invalid project id.');
    const { project: authorizedProject } = await getProjectForUser(project, req.user._id);
    filter.project = authorizedProject._id;
  }
  const status = queryString(req.query.status);
  if (status) filter.status = validateOneOf(status, TASK_STATUSES, 'Status');
  const priority = queryString(req.query.priority);
  if (priority) filter.priority = validateOneOf(priority, TASK_PRIORITIES, 'Priority');

  const assignee = queryString(req.query.assignee);
  if (assignee === 'unassigned') {
    const { manageableWorkspaceIds } = await getUserTaskScope(req.user._id);
    if (!manageableWorkspaceIds.length) throw new ApiError(403, 'You can only view your own calendar assignments.');
    filter.assignee = null;
  } else if (assignee && assignee !== 'me') {
    if (!isValidId(assignee)) throw new ApiError(400, 'Invalid assignee id.');
    const { manageableWorkspaceIds } = await getUserTaskScope(req.user._id);
    if (!manageableWorkspaceIds.length) throw new ApiError(403, 'You can only view your own calendar assignments.');
    filter.assignee = assignee;
  } else if (assignee === 'me') {
    filter.assignee = req.user._id;
  }

  const tasks = await Task.find(filter)
    .sort({ dueDate: 1, priority: -1 })
    .limit(500)
    .populate('project', 'name')
    .populate('assignee', 'name')
    .lean();
  res.json({ success: true, tasks });
});

module.exports = { listCalendarTasks };
