const Project = require('../models/Project');
const Task = require('../models/Task');
const Comment = require('../models/Comment');
const Activity = require('../models/Activity');
const TaskHistory = require('../models/TaskHistory');
const Notification = require('../models/Notification');
const { TASK_PRIORITIES } = require('../utils/constants');
const projectTemplates = require('../utils/projectTemplates');
const { notificationForTask } = require('../utils/notifications');
const { recordTaskHistory } = require('../utils/taskHistory');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { withProgress } = require('../utils/progress');
const { logActivity } = require('../utils/activity');
const {
  getWorkspaceForUser,
  getProjectForUser,
  getUserWorkspaceIds,
  getWorkspaceMembers,
  isAdminRole,
  canCreateProject,
  requireTaskManager,
  isWorkspaceMember,
  getUserTaskScope,
} = require('../utils/access');
const {
  isValidId,
  requireString,
  optionalString,
  parseOptionalDate,
  queryString,
  escapeRegex,
  validateOneOf,
} = require('../utils/validators');

function checkDateOrder(startDate, dueDate) {
  if (startDate && dueDate && dueDate < startDate) {
    throw new ApiError(400, 'Due date cannot be before the start date.');
  }
}

// GET /api/projects/templates
const listProjectTemplates = asyncHandler(async (req, res) => {
  res.json({ success: true, templates: projectTemplates });
});

// POST /api/projects/from-template
const createProjectFromTemplate = asyncHandler(async (req, res) => {
  if (!isValidId(req.body.workspace)) throw new ApiError(400, 'Please choose a workspace.');
  const { workspace, role } = await getWorkspaceForUser(req.body.workspace, req.user._id);
  if (!canCreateProject(req.user, workspace, role)) {
    throw new ApiError(403, 'Only the company owner can create projects in this workspace.');
  }
  requireTaskManager(role, 'You cannot create tasks in this workspace.');

  const templateId = req.body.templateId;
  const template = templateId === 'blank' ? null : projectTemplates.find((item) => item.id === templateId);
  if (templateId && templateId !== 'blank' && !template) throw new ApiError(400, 'Invalid project template.');

  const name = requireString(req.body.name, 'Project name', { max: 80 });
  const description = optionalString(req.body.description, 'Description', { max: 1000 });
  const startDate = parseOptionalDate(req.body.startDate, 'Start date') || null;
  const dueDate = parseOptionalDate(req.body.dueDate, 'Due date') || null;
  checkDateOrder(startDate, dueDate);
  const requestedTasks = req.body.tasks === undefined
    ? (template ? template.tasks.map((item) => ({
      ...item,
      dueDate: startDate && item.dueOffsetDays
        ? new Date(startDate.getTime() + item.dueOffsetDays * 86400000).toISOString().slice(0, 10)
        : null,
    })) : [])
    : req.body.tasks;
  if (!Array.isArray(requestedTasks) || requestedTasks.length > 100) {
    throw new ApiError(400, 'Tasks must be a list of no more than 100 items.');
  }

  const taskValues = requestedTasks.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new ApiError(400, 'Each task must be an object.');
    const assignee = item.assignee || null;
    if (assignee && (!isValidId(assignee) || !isWorkspaceMember(workspace, assignee))) {
      throw new ApiError(400, 'Every assignee must be a member of this workspace.');
    }
    const taskDueDate = parseOptionalDate(item.dueDate, 'Task due date') || null;
    return {
      title: requireString(item.title, 'Task title', { max: 120 }),
      description: optionalString(item.description, 'Task description', { max: 2000 }),
      priority: item.priority === undefined ? 'Medium' : validateOneOf(item.priority, TASK_PRIORITIES, 'Priority'),
      dueDate: taskDueDate,
      assignee,
    };
  });

  let project;
  const createdTasks = [];
  try {
    project = await Project.create({
      name,
      description,
      workspace: workspace._id,
      createdBy: req.user._id,
      startDate,
      dueDate,
    });

    for (const values of taskValues) {
      const task = await Task.create({
        ...values,
        project: project._id,
        workspace: workspace._id,
        createdBy: req.user._id,
      });
      createdTasks.push(task);
      await recordTaskHistory({
        task: task._id,
        workspace: workspace._id,
        project: project._id,
        actor: req.user._id,
        type: 'created',
        toStatus: task.status,
        toAssignee: task.assignee,
      });
      await logActivity({
        workspace: workspace._id,
        project: project._id,
        task: task._id,
        user: req.user._id,
        action: 'task_created',
        message: `created task "${task.title}" from a template`,
      });
      if (task.assignee) {
        await logActivity({
          workspace: workspace._id,
          project: project._id,
          task: task._id,
          user: req.user._id,
          action: 'task_assigned',
          message: `assigned "${task.title}" to a team member`,
        });
        await notificationForTask({
          task,
          recipient: task.assignee,
          actor: req.user._id,
          type: 'task_assigned',
          title: 'New task assigned',
          message: `"${task.title}" was assigned to you.`,
          dedupKey: `task-assigned:${task._id}:${task.assignee}:${task.createdAt.getTime()}`,
        });
      }
    }
    await logActivity({
      workspace: workspace._id,
      project: project._id,
      user: req.user._id,
      action: 'project_created',
      message: `created project "${name}" from a template`,
    });
  } catch (error) {
    const cleanupResults = await Promise.allSettled([
      ...(project ? [
        Project.deleteOne({ _id: project._id }),
        Task.deleteMany({ project: project._id }),
        TaskHistory.deleteMany({ project: project._id }),
        Activity.deleteMany({ project: project._id }),
      ] : []),
      ...(createdTasks.length ? [Notification.deleteMany({ entityId: { $in: createdTasks.map((task) => task._id) } })] : []),
    ]);
    if (cleanupResults.some((result) => result.status === 'rejected')) {
      throw new ApiError(500, 'Project creation failed and cleanup was incomplete. Contact an administrator.');
    }
    throw error;
  }

  res.status(201).json({ success: true, project, tasks: createdTasks });
});

// GET /api/projects?workspace=<id>&search=<text>
const listProjects = asyncHandler(async (req, res) => {
  let workspaceIds = await getUserWorkspaceIds(req.user._id);
  const { taskFilter } = await getUserTaskScope(req.user._id);

  const workspaceParam = queryString(req.query.workspace);
  if (workspaceParam) {
    if (!isValidId(workspaceParam)) throw new ApiError(400, 'Invalid workspace id.');
    if (!workspaceIds.some((id) => id.toString() === workspaceParam)) {
      throw new ApiError(403, 'You do not have access to this workspace.');
    }
    workspaceIds = [workspaceParam];
  }

  const filter = { workspace: { $in: workspaceIds } };
  const search = queryString(req.query.search);
  if (search) filter.name = { $regex: escapeRegex(search), $options: 'i' };

  const projects = await Project.find(filter)
    .sort({ updatedAt: -1 })
    .limit(200)
    .populate('workspace', 'name');

  res.json({ success: true, projects: await withProgress(projects, taskFilter) });
});

// POST /api/projects
const createProject = asyncHandler(async (req, res) => {
  if (!isValidId(req.body.workspace)) throw new ApiError(400, 'Please choose a workspace.');
  const { workspace, role } = await getWorkspaceForUser(req.body.workspace, req.user._id);
  if (!canCreateProject(req.user, workspace, role)) {
    throw new ApiError(403, 'Only the company owner can create projects in this workspace.');
  }

  const name = requireString(req.body.name, 'Project name', { max: 80 });
  const description = optionalString(req.body.description, 'Description', { max: 1000 });
  const startDate = parseOptionalDate(req.body.startDate, 'Start date') || null;
  const dueDate = parseOptionalDate(req.body.dueDate, 'Due date') || null;
  checkDateOrder(startDate, dueDate);

  const project = await Project.create({
    name,
    description,
    workspace: workspace._id,
    createdBy: req.user._id,
    startDate,
    dueDate,
  });

  await logActivity({
    workspace: workspace._id,
    project: project._id,
    user: req.user._id,
    action: 'project_created',
    message: `created project "${name}"`,
  });

  res.status(201).json({ success: true, project });
});

// GET /api/projects/:projectId
const getProject = asyncHandler(async (req, res) => {
  const { project, workspace, role } = await getProjectForUser(req.params.projectId, req.user._id);
  const { taskFilter } = await getUserTaskScope(req.user._id);
  const [withProgressData] = await withProgress([project], taskFilter);
  const members = await getWorkspaceMembers(workspace);

  res.json({
    success: true,
    project: withProgressData,
    workspace: { _id: workspace._id, name: workspace.name },
    members,
    myRole: role,
    canDelete: isAdminRole(role) || project.createdBy.toString() === req.user._id.toString(),
    canEdit: isAdminRole(role) || project.createdBy.toString() === req.user._id.toString(),
  });
});

// PUT /api/projects/:projectId (workspace admin or project creator)
const updateProject = asyncHandler(async (req, res) => {
  const { project, role } = await getProjectForUser(req.params.projectId, req.user._id);
  if (!isAdminRole(role) && project.createdBy.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'Only the project creator, workspace owner, or workspace admin can edit this project.');
  }

  if (req.body.name !== undefined) project.name = requireString(req.body.name, 'Project name', { max: 80 });
  if (req.body.description !== undefined) {
    project.description = optionalString(req.body.description, 'Description', { max: 1000 });
  }
  const startDate = parseOptionalDate(req.body.startDate, 'Start date');
  const dueDate = parseOptionalDate(req.body.dueDate, 'Due date');
  if (startDate !== undefined) project.startDate = startDate;
  if (dueDate !== undefined) project.dueDate = dueDate;
  checkDateOrder(project.startDate, project.dueDate);

  await project.save();
  res.json({ success: true, project });
});

// DELETE /api/projects/:projectId  (owner/admin or the person who created the project)
const deleteProject = asyncHandler(async (req, res) => {
  const { project, role } = await getProjectForUser(req.params.projectId, req.user._id);
  const isCreator = project.createdBy.toString() === req.user._id.toString();
  if (!isAdminRole(role) && !isCreator) {
    throw new ApiError(403, 'Only the owner, an admin, or the project creator can delete this project.');
  }

  const taskIds = await Task.distinct('_id', { project: project._id });
  await Comment.deleteMany({ task: { $in: taskIds } });
  await Notification.deleteMany({ entityId: { $in: taskIds } });
  await TaskHistory.deleteMany({ project: project._id });
  await Task.deleteMany({ project: project._id });
  await Activity.deleteMany({ project: project._id });
  await project.deleteOne();

  res.json({ success: true, message: 'Project deleted.' });
});

module.exports = {
  listProjects,
  listProjectTemplates,
  createProjectFromTemplate,
  createProject,
  getProject,
  updateProject,
  deleteProject,
};
