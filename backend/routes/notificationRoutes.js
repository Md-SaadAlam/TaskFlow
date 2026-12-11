const express = require('express');
const controller = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.use(protect);
router.get('/', validate(), controller.listNotifications);
router.get('/unread-count', validate(), controller.unreadCount);
router.patch('/read-all', validate(), controller.markAllRead);
router.param('notificationId', validateObjectId);
router.patch('/:notificationId/read', validate(), controller.markRead);
router.delete('/:notificationId', validate(), controller.deleteNotification);

module.exports = router;
