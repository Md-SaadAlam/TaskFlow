const test = require('node:test');
const assert = require('node:assert/strict');
const { canManageTasks, requireTaskManager } = require('../utils/access');
const ApiError = require('../utils/ApiError');
const templates = require('../utils/projectTemplates');
const { escapeRegex } = require('../utils/validators');
const { reminderWindowEnd } = require('../utils/deadlineReminders');

const access = require('../utils/access');
const projectId = '64b000000000000000000003';
let taskCreationRole = 'member';
const originalGetProjectForUser = access.getProjectForUser;
access.getProjectForUser = async () => ({ project: { _id: projectId }, workspace: {}, role: taskCreationRole });
const { createTask } = require('../controllers/taskController');
access.getProjectForUser = originalGetProjectForUser;

function controllerError(handler, req) {
  return new Promise((resolve) => {
    handler(req, { status() { return this; }, json() {} }, resolve);
  });
}

test('workspace owners and admins can manage tasks, regular members cannot', () => {
  assert.equal(canManageTasks('owner'), true);
  assert.equal(canManageTasks('admin'), true);
  assert.equal(canManageTasks('member'), false);
  assert.equal(canManageTasks('unknown'), false);
});

test('employee task creation policy fails with HTTP 403', () => {
  assert.throws(
    () => requireTaskManager('member', 'Only workspace managers can create tasks.'),
    (error) => error instanceof ApiError && error.statusCode === 403
  );
  assert.doesNotThrow(() => requireTaskManager('admin'));
});

test('direct task API creation is forbidden for members before payload processing', async () => {
  taskCreationRole = 'member';
  const error = await controllerError(createTask, {
    user: { _id: '64b000000000000000000004' },
    body: { project: projectId },
  });
  assert.equal(error.statusCode, 403);
});

test('Team Lead task creation passes the role gate and validates the payload', async () => {
  taskCreationRole = 'admin';
  const error = await controllerError(createTask, {
    user: { _id: '64b000000000000000000004' },
    body: { project: projectId },
  });
  assert.equal(error.statusCode, 400);
  assert.match(error.message, /Title is required/);
});

test('the project gallery contains the eight requested editable starters', () => {
  assert.equal(templates.length, 8);
  for (const template of templates) {
    assert.ok(template.id);
    assert.ok(template.name);
    assert.ok(template.tasks.length > 0);
    assert.ok(template.tasks.every((task) => ['Low', 'Medium', 'High'].includes(task.priority)));
  }
});

test('search literals are escaped before building regular expressions', () => {
  const expression = new RegExp(escapeRegex('roadmap.*(draft)'), 'i');
  assert.equal(expression.test('roadmap.*(draft)'), true);
  assert.equal(expression.test('roadmap anything draft'), false);
});

test('deadline reminder windows honor fractional-day hour settings', () => {
  const now = new Date('2026-03-01T12:00:00.000Z');
  assert.equal(reminderWindowEnd(now, 36).toISOString(), '2026-03-03T00:00:00.000Z');
});
