import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = 'http://localhost:3000';
let authToken = '';
let testDailyEmpId = '';
const timestamp = Date.now();

test('1. Authenticate as admin', async () => {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@mohsinco.com',
      password: 'MohsinCoSecure2026!'
    })
  });
  assert.equal(res.status, 200, `Login failed: ${res.status}`);
  const data = await res.json();
  assert.ok(data.token, 'Must return token');
  authToken = data.token;
});

test('2. Create an active daily wage employee with joining date 2026-11-25', async () => {
  const res = await fetch(`${BASE_URL}/api/employees`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: `Daily Worker ${timestamp}`,
      email: `daily_${timestamp}@test.com`,
      phone: '03129998877',
      cnic: `42101-${String(timestamp).slice(-7)}-1`,
      department: 'Warehouse',
      designation: 'Packer',
      joining_date: '2026-11-25',
      employment_type: 'daily_wage',
      base_salary: 1500, // Rs 1500 per day
      shift_id: 'shift_gen'
    })
  });
  assert.ok(res.status === 200 || res.status === 201, `Create employee failed: ${res.status}`);
  const data = await res.json();
  assert.ok(data.id, 'Must return employee id');
  testDailyEmpId = data.id;
});

test('3. Daily wage employee can be queried in daily roster for previous date 2026-11-10', async () => {
  // Querying with employee_id allows viewing and synthesizing roster row for employee on dates prior to initial joining_date
  const res = await fetch(`${BASE_URL}/api/attendance?date=2026-11-10&employee_id=${testDailyEmpId}`, {
    headers: { Authorization: `Bearer ${authToken}` }
  });
  assert.equal(res.status, 200);
  const roster = await res.json();
  const found = roster.find(r => r.employee_id === testDailyEmpId);
  assert.ok(found, 'Daily wage employee must be synthesized in daily roster when queried so managers can mark attendance');
});

test('4. POST /api/attendance/override allows empty time strings ("") without 400 validation error', async () => {
  const res = await fetch(`${BASE_URL}/api/attendance/override`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      employee_id: testDailyEmpId,
      date: '2026-11-10',
      check_in_time: '',
      check_out_time: '',
      status: 'present',
      reason: 'Manual backfill for daily wages worker'
    })
  });
  assert.equal(res.status, 200, `Expected 200 OK, got ${res.status}: ${await res.text()}`);
});

test('5. POST /api/attendance/bulk-override allows empty strings on non-working statuses (leave/absent)', async () => {
  const res = await fetch(`${BASE_URL}/api/attendance/bulk-override`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      entries: [
        {
          employee_id: testDailyEmpId,
          date: '2026-11-11',
          check_in_time: '09:00:00',
          check_out_time: '17:00:00',
          status: 'present',
          reason: 'Worked day 11'
        },
        {
          employee_id: testDailyEmpId,
          date: '2026-11-12',
          check_in_time: '',
          check_out_time: '',
          status: 'leave',
          reason: 'Excused leave'
        },
        {
          employee_id: testDailyEmpId,
          date: '2026-11-13',
          check_in_time: '09:00:00',
          check_out_time: '17:00:00',
          status: 'present',
          reason: 'Worked day 13'
        }
      ]
    })
  });
  assert.equal(res.status, 200, `Expected 200 OK, got ${res.status}: ${await res.text()}`);
});

test('6. Monthly payroll calculation credits all worked previous days for daily wage employee', async () => {
  const res = await fetch(`${BASE_URL}/api/payroll/records?month=2026-11`, {
    headers: { Authorization: `Bearer ${authToken}` }
  });
  assert.equal(res.status, 200);
  const payrollList = await res.json();
  const payRecord = payrollList.find(p => p.employee_id === testDailyEmpId);
  assert.ok(payRecord, 'Payroll record must exist for daily wage worker in 2026-11');
  // Days present: 2026-11-10 (present), 2026-11-11 (present), 2026-11-13 (present) = at least 3 days
  assert.ok(payRecord.days_present >= 3, `Expected at least 3 days present, got ${payRecord.days_present}`);
  // Gross earnings: 3 * 1500 = 4500
  assert.ok(payRecord.gross_earnings >= 4500, `Expected gross earnings >= 4500, got ${payRecord.gross_earnings}`);
});

test('7. Locked period for another employee does NOT block attendance override for this employee', async () => {
  // Mark another employee's payroll paid
  const listRes = await fetch(`${BASE_URL}/api/payroll/records?month=2026-11`, {
    headers: { Authorization: `Bearer ${authToken}` }
  });
  const payrollList = await listRes.json();
  const otherRecord = payrollList.find(p => p.employee_id !== testDailyEmpId);
  if (otherRecord) {
    await fetch(`${BASE_URL}/api/payroll/${otherRecord.id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'paid' })
    });

    // Now attempt attendance override for testDailyEmpId on 2026-11-14
    const res = await fetch(`${BASE_URL}/api/attendance/override`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        employee_id: testDailyEmpId,
        date: '2026-11-14',
        check_in_time: '09:00:00',
        check_out_time: '17:00:00',
        status: 'present',
        reason: 'Backfill worked day'
      })
    });

    assert.equal(res.status, 200, `Expected 200 OK because testDailyEmpId is not locked, got ${res.status}`);
  }
});
