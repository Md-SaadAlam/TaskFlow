const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { listCalendarTasks } = require('../controllers/calendarController');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/', protect, validate(), listCalendarTasks);

module.exports = router;
