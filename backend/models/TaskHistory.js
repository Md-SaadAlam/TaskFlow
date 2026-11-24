const mongoose = require('mongoose');

const taskHistorySchema = new mongoose.Schema(
  {
    task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['created', 'status_changed', 'assigned', 'updated', 'commented'], required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    fromAssignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    toAssignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

taskHistorySchema.index({ actor: 1, createdAt: -1 });
taskHistorySchema.index({ task: 1, createdAt: -1 });
taskHistorySchema.index({ workspace: 1, createdAt: -1 });
taskHistorySchema.index({ workspace: 1, actor: 1, createdAt: -1 });
taskHistorySchema.index({ workspace: 1, fromAssignee: 1, createdAt: -1 });
taskHistorySchema.index({ workspace: 1, toAssignee: 1, createdAt: -1 });
taskHistorySchema.index({ workspace: 1, type: 1, toStatus: 1, createdAt: -1 });

module.exports = mongoose.model('TaskHistory', taskHistorySchema);
