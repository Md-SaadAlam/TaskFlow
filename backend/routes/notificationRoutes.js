const express = require('express');
const controller = require('../controllers/notificationController');
const { protect } = require('../middleware/authMiddleware');
const validateObjectId = require('../middleware/validateObjectId');

const router = express.Router();
router.use(protect);
router.get('/', controller.listNotifications);
router.get('/unread-count', controller.unreadCount);
router.patch('/read-all', controller.markAllRead);
router.param('notificationId', validateObjectId);
router.patch('/:notificationId/read', controller.markRead);
router.delete('/:notificationId', controller.deleteNotification);

module.exports = router;
