const express = require('express');
const { getActivity } = require('../controllers/activityController');
const { protect } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/', protect, validate(), getActivity);

module.exports = router;
