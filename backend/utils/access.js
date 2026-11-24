// Authorization helpers. EVERY controller uses these so the backend (not the UI) decides who may do what.
const Workspace = require('../models/Workspace');
const Project = require('../models/Project');
const Task = require('../models/Task');
const TaskHistory = require('../models/TaskHistory');
const ApiError = require('./ApiError');

const isAdminRole = (role) => role === 'owner' || role === 'admin';

// Loads a workspace and confirms the user is a member. Returns the workspace and the user's role.
async function getWorkspaceForUser(workspaceId, userId) {
  const workspace = await Workspace.findById(workspaceId);
  if (!workspace) throw new ApiError(404, 'Workspace not found.');

  const member = workspace.members.find((m) => m.user.toString() === userId.toString());
  if (!member) throw new ApiError(403, 'You do not have access to this workspace.');

  return { workspace, role: member.role };
}

// Project -> its workspace -> membership check.
async function getProjectForUser(projectId, userId) {
  const project = await Project.findById(projectId);
  if (!project) throw new ApiError(404, 'Project not found.');
  const { workspace, role } = await getWorkspaceForUser(project.workspace, userId);
  return { project, workspace, role };
}

// Task -> its workspace -> membership check.
async function getTaskForUser(taskId, userId) {
  const task = await Task.findById(taskId);
  if (!task) throw new ApiError(404, 'Task not found.');
  const { workspace, role } = await getWorkspaceForUser(task.workspace, userId);
  if (role === 'member' && (!task.assignee || task.assignee.toString() !== userId.toString())) {
    const contributed = await TaskHistory.exists({
      task: task._id,
      $or: [{ actor: userId }, { fromAssignee: userId }, { toAssignee: userId }],
    });
    if (!contributed) throw new ApiError(403, 'You can only access tasks assigned to you or tasks you contributed to.');
  }
  return { task, workspace, role };
}

function isWorkspaceMember(workspace, userId) {
  return workspace.members.some((m) => m.user.toString() === userId.toString());
}

// Company-level project administration is intentionally distinct from workspace admin.
// Today the company account that owns a workspace is its only company-level principal.
function canCreateProject(user, workspace, role) {
  return user.accountType === 'company' && role === 'owner' && workspace.owner.toString() === user._id.toString();
}

function canManageTasks(role) {
  return isAdminRole(role);
}

function requireTaskManager(role, message = 'Only workspace owners and Team Leads can manage tasks.') {
  if (!canManageTasks(role)) throw new ApiError(403, message);
}

// Ids of all workspaces the user belongs to.
async function getUserWorkspaceIds(userId) {
  const workspaces = await Workspace.find({ 'members.user': userId }).select('_id');
  return workspaces.map((w) => w._id);
}

async function getUserTaskScope(userId) {
  const workspaces = await Workspace.find({ 'members.user': userId }).select('_id members');
  const manageable = [];
  const personal = [];

  workspaces.forEach((workspace) => {
    const membership = workspace.members.find((member) => member.user.toString() === userId.toString());
    if (membership && canManageTasks(membership.role)) manageable.push(workspace._id);
    else personal.push(workspace._id);
  });

  return {
    workspaceIds: workspaces.map((workspace) => workspace._id),
    manageableWorkspaceIds: manageable,
    taskFilter: manageable.length || personal.length
      ? {
        $or: [
          ...(manageable.length ? [{ workspace: { $in: manageable } }] : []),
          ...(personal.length ? [{ workspace: { $in: personal }, assignee: userId }] : []),
        ],
      }
      : { _id: { $exists: false } },
  };
}

// Members of a workspace as simple objects { _id, name, email, role } (used for assignee dropdowns).
async function getWorkspaceMembers(workspace) {
  await workspace.populate('members.user', 'name email');
  return workspace.members
    .filter((m) => m.user)
    .map((m) => ({ _id: m.user._id, name: m.user.name, email: m.user.email, role: m.role }));
}

module.exports = {
  isAdminRole,
  getWorkspaceForUser,
  getProjectForUser,
  getTaskForUser,
  isWorkspaceMember,
  getUserWorkspaceIds,
  getWorkspaceMembers,
  canCreateProject,
  canManageTasks,
  requireTaskManager,
  getUserTaskScope,
};
