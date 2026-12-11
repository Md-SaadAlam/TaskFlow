const express = require('express');
const { register, login, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimiter');
const { validate, schemas } = require('../middleware/validate');

const router = express.Router();

router.post('/register', authLimiter, validate({ body: schemas.register }), register);
router.post('/login', authLimiter, validate({ body: schemas.login }), login);
router.get('/me', protect, validate(), getMe);

module.exports = router;
