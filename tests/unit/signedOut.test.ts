import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leftSession } from '../../src/utils/signedOut.ts';

test('going from signed in to signed out is the moment to show the login page', () => {
  assert.equal(leftSession('uid1', null, false), true);
  assert.equal(leftSession('uid1', undefined, false), true);
});

test('nothing happens while the first sign-in state is still being read', () => {
  assert.equal(leftSession(undefined, null, true), false);
  assert.equal(leftSession('uid1', null, true), false);
});

test('a person who was never signed in, or who stays signed in, is not sent anywhere', () => {
  assert.equal(leftSession(undefined, null, false), false);
  assert.equal(leftSession(null, null, false), false);
  assert.equal(leftSession('uid1', 'uid1', false), false);
});

test('signing in, or switching straight to another account, is not a sign-out', () => {
  assert.equal(leftSession(null, 'uid1', false), false);
  assert.equal(leftSession('uid1', 'uid2', false), false);
});
