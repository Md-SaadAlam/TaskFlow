const Comment = require('../models/Comment');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { getTaskForUser, isAdminRole } = require('../utils/access');
const { logActivity, touchProject } = require('../utils/activity');
const { notifyTaskStakeholders } = require('../utils/notifications');
const { recordTaskHistory } = require('../utils/taskHistory');
const { requireString } = require('../utils/validators');

function pageValue(value, fallback) { return Number(value) || fallback; }

// GET /api/tasks/:taskId/comments
const getComments = asyncHandler(async (req, res) => {
  const { task, role } = await getTaskForUser(req.params.taskId, req.user._id);
  const page = pageValue(req.query.page, 1);
  const limit = Math.min(pageValue(req.query.limit, 20), 100);
  const filter = { task: task._id };
  const [comments, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: 1 }).skip((page - 1) * limit).limit(limit).populate('author', 'name'),
    Comment.countDocuments(filter),
  ]);
  res.json({ success: true, data: comments, comments, page, limit, total, pages: Math.ceil(total / limit), myRole: role });
});

// POST /api/tasks/:taskId/comments  { text }
const addComment = asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user._id);
  const text = requireString(req.body.text, 'Comment', { max: 1000 });

  const comment = await Comment.create({ task: task._id, author: req.user._id, text });
  await comment.populate('author', 'name');
  await touchProject(task.project);
  await logActivity({
    workspace: task.workspace,
    project: task.project,
    task: task._id,
    user: req.user._id,
    action: 'comment_added',
    message: `commented on "${task.title}"`,
  });
  await recordTaskHistory({
    task: task._id,
    workspace: task.workspace,
    project: task.project,
    actor: req.user._id,
    type: 'commented',
    fromStatus: task.status,
    toStatus: task.status,
    fromAssignee: task.assignee,
    toAssignee: task.assignee,
  });
  await notifyTaskStakeholders({
    task,
    actor: req.user._id,
    type: 'comment_added',
    title: 'New comment on your task',
    message: `${req.user.name} commented on "${task.title}".`,
    eventKey: `task-comment:${comment._id}`,
  });

  res.status(201).json({ success: true, comment });
});

// DELETE /api/tasks/:taskId/comments/:commentId  (author, or owner/admin)
const deleteComment = asyncHandler(async (req, res) => {
  const { task, role } = await getTaskForUser(req.params.taskId, req.user._id);
  const comment = await Comment.findOne({ _id: req.params.commentId, task: task._id });
  if (!comment) throw new ApiError(404, 'Comment not found.');

  const isAuthor = comment.author.toString() === req.user._id.toString();
  if (!isAuthor && !isAdminRole(role)) {
    throw new ApiError(403, 'You can only delete your own comments.');
  }

  await comment.deleteOne();
  res.json({ success: true, message: 'Comment deleted.' });
});

module.exports = { getComments, addComment, deleteComment };
