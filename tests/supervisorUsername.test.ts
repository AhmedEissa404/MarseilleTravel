import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activationCodeSecondsLeft,
  formatCountdown,
  isSupervisorUsernameEmail,
  supervisorAuthErrorMessage,
  supervisorLoginEmail,
  supervisorSetupErrorMessage,
  supervisorUsernameAvailabilityState,
  supervisorUsernameFromEmail,
  supervisorUsernameToEmail,
  validateSupervisorUsername,
} from '../src/utils/supervisorUsername.ts';

test('username: main accounts need a digit, supervisors may use a plain name', () => {
  assert.deepEqual(validateSupervisorUsername('Ahmed1'), { ok: true, username: 'ahmed1' });
  assert.deepEqual(validateSupervisorUsername('  s2upervisor9 '), { ok: true, username: 's2upervisor9' });
  // Main account, letters only: gets the add-numbers message.
  const lettersOnly = validateSupervisorUsername('ahmed');
  assert.equal(lettersOnly.ok, false);
  assert.match(lettersOnly.ok ? '' : lettersOnly.message, /أرقام/);
  // Supervisor, plain name with no digit: accepted (uniqueness is the
  // availability check / database, not the format).
  assert.deepEqual(
    validateSupervisorUsername('Ahmed', { requireDigit: false }),
    { ok: true, username: 'ahmed' },
  );
  assert.deepEqual(
    validateSupervisorUsername('supervisor9', { requireDigit: false }),
    { ok: true, username: 'supervisor9' },
  );
  for (const bad of ['12345', 'ahmed_1', 'أحمد', 'abc']) {
    assert.equal(validateSupervisorUsername(bad, { requireDigit: false }).ok, false, bad);
  }
  // Digits only, symbols, spaces and Arabic letters are refused.
  for (const bad of ['12345', 'ahmed_1', 'ahmed 1', 'ahmed-1', 'أحمد1', 'a1', 'a'.repeat(30) + '1']) {
    assert.equal(validateSupervisorUsername(bad).ok, false, bad);
  }
  assert.equal(validateSupervisorUsername('').ok, false);
});

test('supervisor username maps to a synthetic internal email, login keeps real emails', () => {
  assert.equal(supervisorUsernameToEmail('Ahmed1'), 'ahmed1@supervisor.marseilletravel.local');
  assert.equal(supervisorLoginEmail('ahmed1'), 'ahmed1@supervisor.marseilletravel.local');
  assert.equal(supervisorLoginEmail(' Owner@Example.com '), 'owner@example.com');
  assert.equal(isSupervisorUsernameEmail('ahmed1@supervisor.marseilletravel.local'), true);
  assert.equal(isSupervisorUsernameEmail('ahmed1@example.com'), false);
  assert.equal(supervisorUsernameFromEmail('ahmed1@supervisor.marseilletravel.local'), 'ahmed1');
  assert.equal(supervisorUsernameFromEmail('ahmed1@example.com'), '');
});

test('username availability: failed check is unknown, never taken', () => {
  assert.equal(supervisorUsernameAvailabilityState(true), 'available');
  assert.equal(supervisorUsernameAvailabilityState(false), 'taken');
  // RPC missing before the schema reset / any check error: no taken
  // message, no check mark, submit not blocked on unknown.
  assert.equal(supervisorUsernameAvailabilityState(null), 'unknown');
});

test('activation code countdown: 360 seconds, then expired', () => {
  const issued = Date.parse('2026-12-16T14:00:00Z');
  const expiresAt = new Date(issued + 360_000).toISOString();
  assert.equal(activationCodeSecondsLeft(expiresAt, issued), 360);
  assert.equal(activationCodeSecondsLeft(expiresAt, issued + 61_000), 299);
  assert.equal(activationCodeSecondsLeft(expiresAt, issued + 360_000), 0);
  assert.equal(activationCodeSecondsLeft(expiresAt, issued + 900_000), 0);
  assert.equal(activationCodeSecondsLeft(null, issued), 0);
  assert.equal(activationCodeSecondsLeft('not-a-date', issued), 0);
  assert.equal(formatCountdown(360), '6:00');
  assert.equal(formatCountdown(65), '1:05');
  assert.equal(formatCountdown(0), '0:00');
});

test('supervisor auth errors: unconfirmed email is named, bad credentials stay generic', () => {
  assert.match(supervisorAuthErrorMessage('Email not confirmed'), /Confirm email/);
  assert.match(supervisorAuthErrorMessage('Invalid login credentials'), /غير صحيحة/);
});

test('supervisor setup error: missing RPC before schema reset is named', () => {
  assert.match(
    supervisorSetupErrorMessage('Could not find the function public.request_supervisor_access in the schema cache') || '',
    /السكيما/,
  );
  assert.equal(supervisorSetupErrorMessage('network failure'), null);
});
