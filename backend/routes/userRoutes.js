const express = require('express');
const { updateProfile, changePassword } = require('../controllers/userController');
const { protect } = require('../middleware/authMiddleware');
const { validate, schemas } = require('../middleware/validate');

const router = express.Router();
router.use(protect); // every route below needs a valid login

router.put('/profile', validate({ body: schemas.profile }), updateProfile);
router.put('/password', validate({ body: schemas.passwordChange }), changePassword);

module.exports = router;
