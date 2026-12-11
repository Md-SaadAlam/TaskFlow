const Task = require('../models/Task');
const { notificationForTask } = require('./notifications');
const { logger } = require('./logger');

function positiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function reminderWindowEnd(now, windowHours) {
  return new Date(now.getTime() + windowHours * 60 * 60 * 1000);
}

async function sendDeadlineReminders(now = new Date()) {
  const windowHours = positiveNumber(process.env.DEADLINE_REMINDER_WINDOW_HOURS, 24);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const approachingUntil = reminderWindowEnd(now, windowHours);
  const tasks = await Task.find({
    assignee: { $ne: null },
    dueDate: { $type: 'date', $lte: approachingUntil },
    status: { $ne: 'Done' },
  }).select('_id title dueDate assignee createdBy workspace');

  for (const task of tasks) {
    const overdue = task.dueDate < today;
    const reminderWindow = overdue
      ? `overdue:${now.toISOString().slice(0, 10)}`
      : `approaching:${task.dueDate.toISOString().slice(0, 10)}`;
    await notificationForTask({
      task,
      recipient: task.assignee,
      actor: null,
      type: overdue ? 'task_overdue' : 'deadline_approaching',
      title: overdue ? 'Task is overdue' : 'Deadline approaching',
      message: overdue
        ? `"${task.title}" is overdue.`
        : `"${task.title}" is due soon.`,
      dedupKey: `deadline:${task._id}:${task.assignee}:${reminderWindow}`,
    });
  }
}

function startDeadlineReminders() {
  const intervalMs = positiveNumber(process.env.DEADLINE_REMINDER_INTERVAL_MS, 60 * 60 * 1000);
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await sendDeadlineReminders();
    } catch (error) {
      logger.error({ err: error }, 'Deadline reminder run failed');
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { sendDeadlineReminders, startDeadlineReminders, reminderWindowEnd };
