const Task = require('../models/Task');
const User = require('../models/User');
const Comment = require('../models/Comment');
const Activity = require('../models/Activity');
const Notification = require('../models/Notification');
const TaskHistory = require('../models/TaskHistory');
const { notificationForTask, notifyTaskStakeholders } = require('../utils/notifications');
const { recordTaskHistory } = require('../utils/taskHistory');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { TASK_STATUSES, TASK_PRIORITIES } = require('../utils/constants');
const { startOfTodayUTC, addDays } = require('../utils/dates');
const { logActivity, touchProject } = require('../utils/activity');
const {
  canManageTasks,
  requireTaskManager,
  getProjectForUser,
  getTaskForUser,
  getUserTaskScope,
  getWorkspaceMembers,
  isWorkspaceMember,
} = require('../utils/access');
const {
  isValidId,
  requireString,
  optionalString,
  validateOneOf,
  parseOptionalDate,
  queryString,
  escapeRegex,
} = require('../utils/validators');

const POPULATE_FIELDS = [
  { path: 'assignee', select: 'name email' },
  { path: 'createdBy', select: 'name' },
  { path: 'updatedBy', select: 'name' },
  { path: 'project', select: 'name' },
];

function paginationValue(value, label, fallback, maximum) {
  const text = queryString(value);
  if (!text) return fallback;
  if (!/^\d+$/.test(text)) throw new ApiError(400, `${label} must be a positive integer.`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) {
    throw new ApiError(400, `${label} must be between 1 and ${maximum}.`);
  }
  return number;
}

// GET /api/tasks?project=&status=&priority=&assignee=&search=&due=&sort=&order=
// Without ?project= it returns tasks from every workspace the user belongs to.
const listTasks = asyncHandler(async (req, res) => {
  const conditions = [];
  const { taskFilter, workspaceIds, manageableWorkspaceIds } = await getUserTaskScope(req.user._id);

  const projectParam = queryString(req.query.project);
  if (projectParam) {
    if (!isValidId(projectParam)) throw new ApiError(400, 'Invalid project id.');
    const { project } = await getProjectForUser(projectParam, req.user._id); // membership check
    conditions.push({ project: project._id }, taskFilter);
  } else {
    conditions.push(taskFilter, { workspace: { $in: workspaceIds } });
  }

  const status = queryString(req.query.status);
  if (status) conditions.push({ status: validateOneOf(status, TASK_STATUSES, 'Status') });

  const priority = queryString(req.query.priority);
  if (priority) conditions.push({ priority: validateOneOf(priority, TASK_PRIORITIES, 'Priority') });

  const assignee = queryString(req.query.assignee);
  if (assignee === 'me') conditions.push({ assignee: req.user._id });
  else if (assignee === 'unassigned') conditions.push({ assignee: null });
  else if (assignee) {
    if (!isValidId(assignee)) throw new ApiError(400, 'Invalid assignee id.');
    if (assignee !== req.user._id.toString() && manageableWorkspaceIds.length === 0) {
      throw new ApiError(403, 'You can only filter tasks assigned to you.');
    }
    conditions.push({ assignee });
  }

  const search = queryString(req.query.search);
  if (search) conditions.push({ title: { $regex: escapeRegex(search), $options: 'i' } });

  const due = queryString(req.query.due);
  const today = startOfTodayUTC();
  if (due === 'overdue') {
    conditions.push({ dueDate: { $lt: today } }, { status: { $ne: 'Done' } });
  } else if (due === 'today') {
    conditions.push({ dueDate: { $gte: today, $lt: addDays(today, 1) } });
  } else if (due === 'week') {
    conditions.push({ dueDate: { $gte: today, $lt: addDays(today, 8) } });
  } else if (due === 'none') {
    conditions.push({ dueDate: null });
  } else if (due) {
    throw new ApiError(400, 'Due filter must be one of: overdue, today, week, none.');
  }

  const sort = queryString(req.query.sort) || 'createdAt';
  if (!['dueDate', 'priority', 'createdAt'].includes(sort)) {
    throw new ApiError(400, 'Sort must be one of: dueDate, priority, createdAt.');
  }
  // Sensible default direction: soonest due date first, highest priority first, newest first.
  const defaultOrder = sort === 'dueDate' ? 'asc' : 'desc';
  const order = queryString(req.query.order) === 'asc' || queryString(req.query.order) === 'desc'
    ? queryString(req.query.order)
    : defaultOrder;

  const filter = { $and: conditions };
  const page = paginationValue(req.query.page, 'Page', 1, 1000000);
  const limit = paginationValue(req.query.limit, 'Limit', 20, 100);
  const direction = order === 'asc' ? 1 : -1;
  const stages = [];
  if (sort === 'dueDate') {
    stages.push(
      { $addFields: { dueDateMissing: { $cond: [{ $eq: [{ $ifNull: ['$dueDate', null] }, null] }, 1, 0] } } },
      { $sort: { dueDateMissing: 1, dueDate: direction, _id: 1 } },
      { $project: { dueDateMissing: 0 } }
    );
  } else if (sort === 'priority') {
    stages.push(
      { $addFields: { priorityRank: { $switch: {
        branches: [
          { case: { $eq: ['$priority', 'Low'] }, then: 1 },
          { case: { $eq: ['$priority', 'Medium'] }, then: 2 },
          { case: { $eq: ['$priority', 'High'] }, then: 3 },
          { case: { $eq: ['$priority', 'Urgent'] }, then: 4 },
        ],
        default: 0,
      } } } },
      { $sort: { priorityRank: direction, _id: 1 } },
      { $project: { priorityRank: 0 } }
    );
  } else {
    stages.push({ $sort: { createdAt: direction, _id: 1 } });
  }

  const [tasks, total] = await Promise.all([
    Task.aggregate([
      { $match: filter },
      ...stages,
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ]),
    Task.countDocuments(filter),
  ]);
  const populatedTasks = await Task.populate(tasks, [
    { path: 'assignee', select: 'name email' },
    { path: 'project', select: 'name' },
  ]);

  res.json({ success: true, data: populatedTasks, tasks: populatedTasks, page, limit, total, pages: Math.ceil(total / limit) });
});

// Checks and applies the fields that were sent, then saves and writes activity records.
// Used by both PUT /:taskId and PATCH /:taskId/status so the rules live in one place.
async function applyTaskUpdates(task, body, workspace, user) {
  const changedFields = [];
  let statusChange = null;
  let assigneeChanged = false;
  const previousAssignee = task.assignee ? task.assignee.toString() : null;

  if (body.title !== undefined) {
    const title = requireString(body.title, 'Title', { max: 120 });
    if (title !== task.title) { task.title = title; changedFields.push('title'); }
  }
  if (body.description !== undefined) {
    const description = optionalString(body.description, 'Description', { max: 2000 });
    if (description !== task.description) { task.description = description; changedFields.push('description'); }
  }
  if (body.priority !== undefined) {
    const priority = validateOneOf(body.priority, TASK_PRIORITIES, 'Priority');
    if (priority !== task.priority) { task.priority = priority; changedFields.push(`priority (${priority})`); }
  }
  const dueDate = parseOptionalDate(body.dueDate, 'Due date');
  if (dueDate !== undefined) {
    const oldTime = task.dueDate ? task.dueDate.getTime() : null;
    const newTime = dueDate ? dueDate.getTime() : null;
    if (oldTime !== newTime) { task.dueDate = dueDate; changedFields.push('due date'); }
  }
  if (body.status !== undefined) {
    const status = validateOneOf(body.status, TASK_STATUSES, 'Status');
    if (status !== task.status) {
      statusChange = { from: task.status, to: status };
      task.status = status;
      task.completedAt = status === 'Done' ? new Date() : null;
    }
  }
  if (body.assignee !== undefined) {
    const newAssignee = body.assignee === '' ? null : body.assignee;
    if (newAssignee !== null) {
      if (!isValidId(newAssignee)) throw new ApiError(400, 'Invalid assignee.');
      if (!isWorkspaceMember(workspace, newAssignee)) {
        throw new ApiError(400, 'The assignee must be a member of this workspace.');
      }
    }
    const oldAssignee = task.assignee ? task.assignee.toString() : null;
    if (oldAssignee !== newAssignee) { task.assignee = newAssignee; assigneeChanged = true; }
  }

  if (!task.isModified()) return; // nothing changed

  task.updatedBy = user._id;
  await task.save();
  await touchProject(task.project);

  const base = { workspace: task.workspace, project: task.project, task: task._id, user: user._id };
  if (statusChange) {
    await logActivity({ ...base, action: 'status_changed', message: `moved "${task.title}" from ${statusChange.from} to ${statusChange.to}` });
    await recordTaskHistory({
      task: task._id,
      workspace: task.workspace,
      project: task.project,
      actor: user._id,
      type: 'status_changed',
      fromStatus: statusChange.from,
      toStatus: statusChange.to,
      fromAssignee: task.assignee,
      toAssignee: task.assignee,
    });
    await notifyTaskStakeholders({
      task,
      actor: user._id,
      type: 'status_changed',
      title: 'Task status updated',
      message: `"${task.title}" moved to ${statusChange.to}.`,
      eventKey: `task-status:${task._id}:${Date.now()}`,
    });
  }
  if (assigneeChanged) {
    let message = `unassigned "${task.title}"`;
    if (task.assignee) {
      const person = await User.findById(task.assignee).select('name');
      message = `assigned "${task.title}" to ${person ? person.name : 'a team member'}`;
    }
    await logActivity({ ...base, action: 'task_assigned', message });
    await recordTaskHistory({
      task: task._id,
      workspace: task.workspace,
      project: task.project,
      actor: user._id,
      type: 'assigned',
      fromAssignee: previousAssignee,
      toAssignee: task.assignee,
      fromStatus: task.status,
      toStatus: task.status,
    });
    if (task.assignee) {
      await notificationForTask({
        task,
        recipient: task.assignee,
        actor: user._id,
        type: previousAssignee ? 'task_reassigned' : 'task_assigned',
        title: previousAssignee ? 'Task reassigned to you' : 'New task assigned',
        message: `"${task.title}" was assigned to you.`,
        dedupKey: `task-assigned:${task._id}:${task.assignee}:${task.updatedAt.getTime()}`,
      });
    }
    if (previousAssignee && previousAssignee !== task.assignee?.toString()) {
      await notificationForTask({
        task,
        recipient: previousAssignee,
        actor: user._id,
        type: 'task_reassigned',
        title: 'Task reassigned',
        message: `"${task.title}" was reassigned to another team member.`,
        dedupKey: `task-unassigned:${task._id}:${task.assignee || 'none'}:${task.updatedAt.getTime()}`,
      });
    }
  }
  if (changedFields.length > 0) {
    await logActivity({ ...base, action: 'task_updated', message: `updated ${changedFields.join(', ')} on "${task.title}"` });
    await recordTaskHistory({
      task: task._id,
      workspace: task.workspace,
      project: task.project,
      actor: user._id,
      type: 'updated',
      fromStatus: task.status,
      toStatus: task.status,
      fromAssignee: task.assignee,
      toAssignee: task.assignee,
    });
    await notifyTaskStakeholders({
      task,
      actor: user._id,
      type: 'task_updated',
      title: 'Task details updated',
      message: `"${task.title}" was updated (${changedFields.join(', ')}).`,
      eventKey: `task-updated:${task._id}:${task.updatedAt.getTime()}`,
    });
  }
}

// POST /api/tasks
const createTask = asyncHandler(async (req, res) => {
  if (!isValidId(req.body.project)) throw new ApiError(400, 'Please choose a project.');
  const { project, workspace, role } = await getProjectForUser(req.body.project, req.user._id);
  requireTaskManager(role, 'Only workspace owners and Team Leads can create tasks.');

  const title = requireString(req.body.title, 'Title', { max: 120 });
  const description = optionalString(req.body.description, 'Description', { max: 2000 });
  const status = req.body.status === undefined ? 'To Do' : validateOneOf(req.body.status, TASK_STATUSES, 'Status');
  const priority = req.body.priority === undefined ? 'Medium' : validateOneOf(req.body.priority, TASK_PRIORITIES, 'Priority');
  const dueDate = parseOptionalDate(req.body.dueDate, 'Due date') || null;

  let assignee = null;
  if (req.body.assignee) {
    if (!isValidId(req.body.assignee) || !isWorkspaceMember(workspace, req.body.assignee)) {
      throw new ApiError(400, 'The assignee must be a member of this workspace.');
    }
    assignee = req.body.assignee;
  }

  const task = await Task.create({
    title,
    description,
    project: project._id,
    workspace: workspace._id,
    status,
    priority,
    dueDate,
    completedAt: status === 'Done' ? new Date() : null,
    assignee,
    createdBy: req.user._id,
  });
  await touchProject(project._id);

  const base = { workspace: workspace._id, project: project._id, task: task._id, user: req.user._id };
  await logActivity({ ...base, action: 'task_created', message: `created task "${title}"` });
  await recordTaskHistory({
    task: task._id,
    workspace: workspace._id,
    project: project._id,
    actor: req.user._id,
    type: 'created',
    toStatus: status,
    toAssignee: assignee,
  });
  if (assignee) {
    const person = await User.findById(assignee).select('name');
    await logActivity({ ...base, action: 'task_assigned', message: `assigned "${title}" to ${person ? person.name : 'a team member'}` });
    await notificationForTask({
      task,
      recipient: assignee,
      actor: req.user._id,
      type: 'task_assigned',
      title: 'New task assigned',
      message: `"${title}" was assigned to you.`,
      dedupKey: `task-assigned:${task._id}:${assignee}:${task.createdAt.getTime()}`,
    });
  }

  await task.populate(POPULATE_FIELDS);
  res.status(201).json({ success: true, task });
});

// GET /api/tasks/:taskId
const getTask = asyncHandler(async (req, res) => {
  const { task, workspace, role } = await getTaskForUser(req.params.taskId, req.user._id);
  const members = await getWorkspaceMembers(workspace);
  await task.populate(POPULATE_FIELDS);

  res.json({
    success: true,
    task,
    members,
    myRole: role,
    canDelete: canManageTasks(role),
    canEdit: canManageTasks(role),
    canUpdateStatus: canManageTasks(role) || task.assignee?._id?.toString() === req.user._id.toString(),
  });
});

// PUT /api/tasks/:taskId  (any workspace member)
const updateTask = asyncHandler(async (req, res) => {
  const { task, workspace, role } = await getTaskForUser(req.params.taskId, req.user._id);
  if (!canManageTasks(role) && (!task.assignee || task.assignee.toString() !== req.user._id.toString())) {
    throw new ApiError(403, 'You may update the status only while the task is assigned to you.');
  }
  if (!canManageTasks(role) && Object.keys(req.body).some((key) => key !== 'status')) {
    throw new ApiError(403, 'Employees may only update the status of tasks assigned to them.');
  }
  await applyTaskUpdates(task, req.body, workspace, req.user);
  await task.populate(POPULATE_FIELDS);
  res.json({ success: true, task });
});

// PATCH /api/tasks/:taskId/status  { status }  (used by the Kanban board)
const updateTaskStatus = asyncHandler(async (req, res) => {
  if (req.body.status === undefined) throw new ApiError(400, 'Status is required.');
  const { task, workspace, role } = await getTaskForUser(req.params.taskId, req.user._id);
  if (!canManageTasks(role) && (!task.assignee || task.assignee.toString() !== req.user._id.toString())) {
    throw new ApiError(403, 'You may update the status only while the task is assigned to you.');
  }
  await applyTaskUpdates(task, { status: req.body.status }, workspace, req.user); // only the status is applied
  await task.populate(POPULATE_FIELDS);
  res.json({ success: true, task });
});

// DELETE /api/tasks/:taskId  (owner/admin or the task creator)
const deleteTask = asyncHandler(async (req, res) => {
  const { task, role } = await getTaskForUser(req.params.taskId, req.user._id);
  requireTaskManager(role, 'Only workspace owners and Team Leads can delete tasks.');

  await Comment.deleteMany({ task: task._id });
  await Notification.deleteMany({ entityId: task._id });
  await TaskHistory.deleteMany({ task: task._id });
  await Activity.deleteMany({ task: task._id });
  await task.deleteOne();
  await touchProject(task.project);
  await logActivity({
    workspace: task.workspace,
    project: task.project,
    user: req.user._id,
    action: 'task_deleted',
    message: `deleted task "${task.title}"`,
  });

  res.json({ success: true, message: 'Task deleted.' });
});

module.exports = { listTasks, createTask, getTask, updateTask, updateTaskStatus, deleteTask };
