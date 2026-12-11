const Activity = require('../models/Activity');
const Project = require('../models/Project');
const { logger } = require('./logger');

// Saves one activity line. A logging failure must never break the real action, so errors are only logged.
async function logActivity({ workspace, project, task = null, user, action, message }) {
  try {
    await Activity.create({ workspace, project, task, user, action, message });
  } catch (error) {
    logger.error({ err: error }, 'Could not save activity');
  }
}

// Bumps the project's "updatedAt" so "recently updated projects" reflects task changes.
async function touchProject(projectId) {
  try {
    await Project.updateOne({ _id: projectId }, { $set: { updatedAt: new Date() } });
  } catch (error) {
    logger.error({ err: error }, 'Could not update project timestamp');
  }
}

module.exports = { logActivity, touchProject };
