import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = 'http://localhost:3000';
let authToken = '';
let createdShiftId = '';

test('1. Admin login succeeds', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@mohsinco.com',
      password: 'MohsinCoSecure2026!'
    })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.token);
  authToken = data.token;
});

test('2. Create temporary shift for deletion test', async () => {
  const res = await fetch(`${BASE_URL}/api/shifts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: `Temp Shift ${Date.now()}`,
      check_in_time: '10:00',
      check_out_time: '18:00',
      grace_period_minutes: 15,
      mark_absent_after_grace: true
    })
  });
  assert.equal(res.status, 200);
  const shift = await res.json();
  assert.ok(shift.id);
  createdShiftId = shift.id;
});

test('3. DELETE /api/shifts/:id returns 404 for unknown shift', async () => {
  const res = await fetch(`${BASE_URL}/api/shifts/shift_does_not_exist`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` }
  });
  assert.equal(res.status, 404);
});

test('4. DELETE /api/shifts/:id deletes shift and removes it from GET /api/shifts', async () => {
  const delRes = await fetch(`${BASE_URL}/api/shifts/${createdShiftId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` }
  });
  assert.equal(delRes.status, 200);
  const delData = await delRes.json();
  assert.equal(delData.success, true);

  const listRes = await fetch(`${BASE_URL}/api/shifts`, {
    headers: { Authorization: `Bearer ${authToken}` }
  });
  assert.equal(listRes.status, 200);
  const shifts = await listRes.json();
  assert.equal(shifts.some(s => s.id === createdShiftId), false, 'Deleted shift must not appear in GET /api/shifts');
});
