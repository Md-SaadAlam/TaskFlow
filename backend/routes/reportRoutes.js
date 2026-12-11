const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { getReports } = require('../controllers/reportController');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/', protect, validate(), getReports);

module.exports = router;
