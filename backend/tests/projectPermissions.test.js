const test = require('node:test');
const assert = require('node:assert/strict');
const { canCreateProject } = require('../utils/access');

const companyOwner = '64b000000000000000000001';
const employeeAdmin = '64b000000000000000000002';
const companyWorkspace = { owner: { toString: () => companyOwner } };

test('company account that owns the workspace can create projects', () => {
  assert.equal(
    canCreateProject({ _id: companyOwner, accountType: 'company' }, companyWorkspace, 'owner'),
    true
  );
});

test('workspace admin does not receive company project creation permission', () => {
  assert.equal(
    canCreateProject({ _id: employeeAdmin, accountType: 'employee' }, companyWorkspace, 'admin'),
    false
  );
});

test('company account without workspace ownership cannot create projects', () => {
  assert.equal(
    canCreateProject({ _id: employeeAdmin, accountType: 'company' }, companyWorkspace, 'member'),
    false
  );
});
