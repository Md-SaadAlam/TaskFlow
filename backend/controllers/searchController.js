const Project = require('../models/Project');
const Task = require('../models/Task');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const { getUserWorkspaceIds, getUserTaskScope } = require('../utils/access');
const { queryString } = require('../utils/validators');

const search = asyncHandler(async (req, res) => {
  const term = queryString(req.query.q);
  if (term.length > 100) throw new ApiError(400, 'Search query must be at most 100 characters.');
  if (req.query.type && !['project', 'task'].includes(queryString(req.query.type))) {
    throw new ApiError(400, 'Type must be project or task.');
  }
  const searchTerm = term.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (searchTerm.length < 2) {
    res.json({ success: true, query: term, projects: [], tasks: [] });
    return;
  }

  const workspaceIds = await getUserWorkspaceIds(req.user._id);
  const { taskFilter } = await getUserTaskScope(req.user._id);
  const type = queryString(req.query.type);
  const [projects, tasks] = await Promise.all([
    type === 'task' ? [] : Project.find({
      workspace: { $in: workspaceIds },
      $text: { $search: searchTerm },
    }).sort({ updatedAt: -1 }).limit(8).select('name description workspace').populate('workspace', 'name').lean(),
    type === 'project' ? [] : Task.find({
      ...taskFilter,
      $text: { $search: searchTerm },
    }).sort({ updatedAt: -1 }).limit(10).select('title description status priority dueDate project workspace').populate('project', 'name').lean(),
  ]);
  res.json({ success: true, query: searchTerm, projects, tasks });
});

module.exports = { search };
