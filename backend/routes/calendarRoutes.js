const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { listCalendarTasks } = require('../controllers/calendarController');

const router = express.Router();
router.get('/', protect, listCalendarTasks);

module.exports = router;
