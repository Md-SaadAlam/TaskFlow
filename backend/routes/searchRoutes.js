const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { search } = require('../controllers/searchController');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.get('/', protect, validate(), search);

module.exports = router;
