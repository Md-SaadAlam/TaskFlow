const TaskHistory = require('../models/TaskHistory');

function recordTaskHistory(entry) {
  return TaskHistory.create(entry);
}

module.exports = { recordTaskHistory };
