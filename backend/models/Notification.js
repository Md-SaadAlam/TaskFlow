const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    type: {
      type: String,
      enum: ['task_assigned', 'task_reassigned', 'deadline_approaching', 'task_overdue', 'status_changed', 'task_updated', 'comment_added'],
      required: true,
    },
    title: { type: String, required: true, maxlength: 120 },
    message: { type: String, required: true, maxlength: 300 },
    entityType: { type: String, enum: ['task'], required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    readAt: { type: Date, default: null },
    dedupKey: { type: String, default: undefined, maxlength: 180 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

notificationSchema.index({ recipient: 1, readAt: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupKey: 1 },
  { unique: true, partialFilterExpression: { dedupKey: { $type: 'string' } } }
);

module.exports = mongoose.model('Notification', notificationSchema);
