const express = require('express');
const controller = require('../controllers/projectController');
const { protect } = require('../middleware/authMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { validate, schemas } = require('../middleware/validate');

const router = express.Router();
router.use(protect);
router.param('projectId', validateObjectId);

router.get('/templates', validate(), controller.listProjectTemplates);
router.post('/from-template', validate({ body: schemas.projectTemplate }), controller.createProjectFromTemplate);
router.route('/').get(validate(), controller.listProjects).post(validate({ body: schemas.projectCreate }), controller.createProject);
router
  .route('/:projectId')
  .get(validate(), controller.getProject)
  .put(validate({ body: schemas.projectUpdate }), controller.updateProject)
  .delete(validate(), controller.deleteProject);

module.exports = router;
