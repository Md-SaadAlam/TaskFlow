const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { getUserWorkspaceIds } = require('../utils/access');
const { queryString } = require('../utils/validators');

function parsePage(value, label, fallback) {
  const raw = queryString(value);
  if (!raw) return fallback;
  const number = Number(raw);
  if (!Number.isInteger(number) || number < 1) throw new ApiError(400, `${label} must be a positive integer.`);
  return number;
}

async function visibleNotificationFilter(userId) {
  const workspaceIds = await getUserWorkspaceIds(userId);
  return { recipient: userId, workspace: { $in: workspaceIds } };
}

const listNotifications = asyncHandler(async (req, res) => {
  const page = parsePage(req.query.page, 'Page', 1);
  const limit = Math.min(parsePage(req.query.limit, 'Limit', 20), 100);
  const filter = await visibleNotificationFilter(req.user._id);
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('actor', 'name')
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, readAt: null }),
  ]);
  res.json({ success: true, data: notifications, notifications, unreadCount, page, limit, pages: Math.ceil(total / limit), total });
});

const unreadCount = asyncHandler(async (req, res) => {
  const filter = await visibleNotificationFilter(req.user._id);
  const count = await Notification.countDocuments({ ...filter, readAt: null });
  res.json({ success: true, count });
});

const markRead = asyncHandler(async (req, res) => {
  const filter = await visibleNotificationFilter(req.user._id);
  const notification = await Notification.findOneAndUpdate(
    { ...filter, _id: req.params.notificationId },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!notification) throw new ApiError(404, 'Notification not found.');
  res.json({ success: true, notification });
});

const markAllRead = asyncHandler(async (req, res) => {
  const filter = await visibleNotificationFilter(req.user._id);
  const result = await Notification.updateMany({ ...filter, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ success: true, updated: result.modifiedCount });
});

const deleteNotification = asyncHandler(async (req, res) => {
  const filter = await visibleNotificationFilter(req.user._id);
  const result = await Notification.deleteOne({ ...filter, _id: req.params.notificationId });
  if (!result.deletedCount) throw new ApiError(404, 'Notification not found.');
  res.json({ success: true });
});

module.exports = { listNotifications, unreadCount, markRead, markAllRead, deleteNotification };
