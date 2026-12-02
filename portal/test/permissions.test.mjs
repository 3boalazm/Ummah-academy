// Role policy: ops is an allowlist, admin is everything, nobody gets a mistyped or future action by accident.
import test from 'node:test';
import assert from 'node:assert/strict';
import { can, OPS_ACTIONS } from '../src/domain/permissions.mjs';

const state = { guardians: [], assignments: [], sessions: [], students: [] };
const admin = { id: 'u-admin', role: 'admin', status: 'active' };
const ops = { id: 'u-ops', role: 'ops', status: 'active' };

test('ops keeps everything the portal enforces today, except demo.reset and website.publish', () => {
  for (const action of OPS_ACTIONS) assert.equal(can(ops, action, null, state), true, action);
  assert.equal(can(ops, 'demo.reset', null, state), false, 'demo.reset is admin only');
  assert.equal(can(ops, 'website.publish', null, state), false, 'the website is published through the CMS, never the portal');
  assert.equal(OPS_ACTIONS.has('demo.reset'), false);
});

test('ops is default-deny: an action nobody listed (new, or mistyped) is refused', () => {
  for (const action of ['made.up', 'people.adminn', 'payment.delete', 'user.impersonate', '', undefined]) {
    assert.equal(can(ops, action, null, state), false, String(action));
  }
});

test('a disabled ops account can do nothing', () => {
  assert.equal(can({ ...ops, status: 'disabled' }, 'dashboard.read', null, state), false);
});

test('admin can do everything, including demo.reset', () => {
  for (const action of [...OPS_ACTIONS, 'demo.reset', 'made.up']) assert.equal(can(admin, action, null, state), true, action);
});

test('teachers, guardians and students never get the back-office actions', () => {
  const back = ['people.admin', 'payment.write', 'subscription.write', 'student.write', 'audit.read', 'integrity.read', 'demo.reset', 'session.create', 'teacher.assign'];
  for (const actor of [{ id: 't', role: 'teacher', teacherId: 'tch1', status: 'active' }, { id: 'g', role: 'guardian', guardianId: 'g1', status: 'active' }, { id: 's', role: 'student', studentId: 's1', status: 'active' }]) {
    for (const action of back) assert.equal(can(actor, action, null, state), false, `${actor.role} / ${action}`);
  }
});
