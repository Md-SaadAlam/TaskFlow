const Notification = require('../models/Notification');

async function createNotification(notification) {
  try {
    return await Notification.create(notification);
  } catch (error) {
    if (error.code === 11000 && notification.dedupKey) {
      return Notification.findOne({ recipient: notification.recipient, dedupKey: notification.dedupKey });
    }
    throw error;
  }
}

function notificationForTask({ task, recipient, actor, type, title, message, dedupKey }) {
  if (!recipient || recipient.toString() === actor?.toString()) return null;
  return createNotification({
    recipient,
    actor: actor || null,
    workspace: task.workspace,
    type,
    title,
    message,
    entityType: 'task',
    entityId: task._id,
    dedupKey,
  });
}

async function notifyTaskStakeholders({ task, actor, type, title, message, eventKey }) {
  const recipients = new Set(
    [task.assignee, task.createdBy]
      .filter(Boolean)
      .map((id) => id.toString())
  );
  await Promise.all([...recipients].map((recipient) =>
    notificationForTask({
      task,
      recipient,
      actor,
      type,
      title,
      message,
      dedupKey: `${eventKey}:${recipient}`,
    })
  ));
}

module.exports = { createNotification, notificationForTask, notifyTaskStakeholders };
