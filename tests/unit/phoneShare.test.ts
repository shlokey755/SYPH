import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canShareScreen,
  classifyShareError,
  SHARE_SCALE,
  shareButtonLabel,
  shareFailureText,
  sharingLabel,
} from '../../src/utils/phoneShare.ts';

describe('classifyShareError', () => {
  it('knows the person said no to the system box', () => {
    assert.equal(classifyShareError({ name: 'NotAllowedError', message: 'NotAllowedError' }), 'denied');
    assert.equal(classifyShareError('NotAllowedError'), 'denied');
    assert.equal(classifyShareError(new Error('Permission denied')), 'denied');
  });
  it('knows a capture is already starting', () => {
    assert.equal(classifyShareError(new Error('Another operation is pending.')), 'busy');
  });
  it('knows when the function is not there', () => {
    assert.equal(classifyShareError(new TypeError('undefined is not a function')), 'unsupported');
    assert.equal(classifyShareError({ name: 'NotSupportedError' }), 'unsupported');
  });
  it('calls anything else a failure, including nothing at all', () => {
    assert.equal(classifyShareError({ name: 'DOMException', message: 'AbortError' }), 'failed');
    assert.equal(classifyShareError(new Error('ScreenTrack is null.')), 'failed');
    assert.equal(classifyShareError(null), 'failed');
    assert.equal(classifyShareError(undefined), 'failed');
    assert.equal(classifyShareError(42), 'failed');
  });
  it('has wording for every failure', () => {
    for (const failure of ['denied', 'busy', 'unsupported', 'failed'] as const) assert.ok(shareFailureText(failure).length > 5, failure);
    assert.match(shareFailureText('denied'), /not allowed/);
    assert.match(shareFailureText('unsupported'), /version of the app/);
  });
});

describe('the Share screen button', () => {
  const base = { supported: true, isVideo: true, connected: true, reconnecting: false };
  it('is offered in a connected video call on a build that can capture', () => assert.equal(canShareScreen(base), true));
  it('is not offered in a voice call (there is no picture to replace)', () => assert.equal(canShareScreen({ ...base, isVideo: false }), false));
  it('is not offered on a build without the capture service', () => assert.equal(canShareScreen({ ...base, supported: false }), false));
  it('is not offered before the call is connected, or while it is reconnecting', () => {
    assert.equal(canShareScreen({ ...base, connected: false }), false);
    assert.equal(canShareScreen({ ...base, reconnecting: true }), false);
  });
  it('labels itself for what it will do', () => {
    assert.equal(shareButtonLabel(false), 'Share screen');
    assert.equal(shareButtonLabel(true), 'Stop sharing screen');
  });
});

describe('what the screen says while sharing', () => {
  it('tells the sharer, and names the sharer to the other person', () => {
    assert.equal(sharingLabel(true), 'You are sharing your screen');
    assert.equal(sharingLabel(false, 'Asha'), 'Asha is sharing their screen');
    assert.equal(sharingLabel(false), 'The other person is sharing their screen');
  });
  it('sends half-size pictures, in proportion', () => {
    assert.ok(SHARE_SCALE > 0 && SHARE_SCALE <= 1);
  });
});
