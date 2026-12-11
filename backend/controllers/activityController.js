const Activity = require('../models/Activity');
const Task = require('../models/Task');
const TaskHistory = require('../models/TaskHistory');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { getProjectForUser, getTaskForUser, getUserTaskScope } = require('../utils/access');
const { isValidId, queryString } = require('../utils/validators');

// GET /api/activity?project=<id>  or  ?task=<id>   (&limit=20)
const getActivity = asyncHandler(async (req, res) => {
  const projectId = queryString(req.query.project);
  const taskId = queryString(req.query.task);
  const page = Math.max(parseInt(queryString(req.query.page), 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(queryString(req.query.limit), 10) || 20, 1), 100);

  let filter;
  if (taskId) {
    if (!isValidId(taskId)) throw new ApiError(400, 'Invalid task id.');
    const { task } = await getTaskForUser(taskId, req.user._id);
    filter = { task: task._id };
  } else if (projectId) {
    if (!isValidId(projectId)) throw new ApiError(400, 'Invalid project id.');
    const { project, workspace, role } = await getProjectForUser(projectId, req.user._id);
    if (role === 'owner' || role === 'admin') {
      filter = { project: project._id };
    } else {
      const { taskFilter } = await getUserTaskScope(req.user._id);
      const [assignedTaskIds, contributedTaskIds] = await Promise.all([
        Task.distinct('_id', { $and: [{ project: project._id }, taskFilter] }),
        TaskHistory.distinct('task', {
          project: project._id,
          workspace: workspace._id,
          $or: [{ actor: req.user._id }, { fromAssignee: req.user._id }, { toAssignee: req.user._id }],
        }),
      ]);
      filter = { project: project._id, task: { $in: [...new Set([...assignedTaskIds, ...contributedTaskIds].map(String))] } };
    }
  } else {
    throw new ApiError(400, 'Provide either ?project=<id> or ?task=<id>.');
  }

  const [activity, total] = await Promise.all([
    Activity.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('user', 'name'),
    Activity.countDocuments(filter),
  ]);
  res.json({ success: true, data: activity, activity, page, limit, total, pages: Math.ceil(total / limit) });
});

module.exports = { getActivity };
