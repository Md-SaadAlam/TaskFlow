const express = require('express');
const controller = require('../controllers/workspaceController');
const { protect } = require('../middleware/authMiddleware');
const validateObjectId = require('../middleware/validateObjectId');
const { getWorkspaceTaskReport } = require('../controllers/dashboardController');
const { validate, schemas } = require('../middleware/validate');

const router = express.Router();
router.use(protect);
router.param('workspaceId', validateObjectId);
router.param('userId', validateObjectId);
router.get('/:workspaceId/analytics/task-report', validate(), getWorkspaceTaskReport);

router.route('/').get(validate(), controller.listWorkspaces).post(validate({ body: schemas.workspaceCreate }), controller.createWorkspace);
router
  .route('/:workspaceId')
  .get(validate(), controller.getWorkspace)
  .put(validate({ body: schemas.workspaceUpdate }), controller.updateWorkspace)
  .delete(validate(), controller.deleteWorkspace);

router.post('/:workspaceId/members', validate({ body: schemas.memberAdd }), controller.addMember);
router.patch('/:workspaceId/members/:userId', validate({ body: schemas.memberRole }), controller.updateMemberRole);
router.delete('/:workspaceId/members/:userId', validate(), controller.removeMember);

module.exports = router;
