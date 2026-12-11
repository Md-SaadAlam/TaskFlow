const express = require('express');
const taskController = require('../controllers/taskController');
const commentController = require('../controllers/commentController');
const { protect } = require('../middleware/authMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { validate, schemas } = require('../middleware/validate');

const router = express.Router();
router.use(protect);
router.param('taskId', validateObjectId);
router.param('commentId', validateObjectId);

router.route('/').get(validate(), taskController.listTasks).post(validate({ body: schemas.taskCreate }), taskController.createTask);
router
  .route('/:taskId')
  .get(validate(), taskController.getTask)
  .put(validate({ body: schemas.taskUpdate }), taskController.updateTask)
  .delete(validate(), taskController.deleteTask);
router.patch('/:taskId/status', validate({ body: schemas.status }), taskController.updateTaskStatus);

router
  .route('/:taskId/comments')
  .get(validate(), commentController.getComments)
  .post(validate({ body: schemas.comment }), commentController.addComment);
router.delete('/:taskId/comments/:commentId', validate(), commentController.deleteComment);

module.exports = router;
