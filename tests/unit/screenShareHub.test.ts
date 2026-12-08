/**
 * screenShareHub.test.ts
 * The hub that runs screen sharing and "take control" (services/screenShareHub.ts), with two or three hubs wired together by
 * fake links: no browser, no WebRTC. What is checked is the rules: who sees what, who may ask, who may point, and what ends control.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import {
  type Capture,
  type HubDeps,
  type PointerInput,
  type ShareHub,
  type ShareLink,
  createShareHub,
} from '../../src/services/screenShareHub.ts';
import * as rules from '../../src/utils/screenShare.ts';

const { ASK_TIMEOUT_MS, MAX_CLICKS_PER_SECOND } = rules;
type ShareMessage = import('../../src/utils/screenShare.ts').ShareMessage;

interface FakeStream {
  id: string;
}

interface Person {
  hub: ShareHub<FakeStream>;
  inputs: PointerInput[];
  keys: string[];
  released: FakeStream[];
  /** Makes the next screen picked controllable or not, or makes the picker fail. */
  next: { stream: FakeStream; controllable: boolean } | 'cancel';
  /** What the browser's "Stop sharing" bar calls. */
  endCapture: () => void;
}

function person(streamId: string, controllable = true): Person {
  const inputs: PointerInput[] = [];
  const keys: string[] = [];
  const released: FakeStream[] = [];
  const me: Person = {
    hub: undefined as unknown as ShareHub<FakeStream>,
    inputs,
    keys,
    released,
    next: { stream: { id: streamId }, controllable },
    endCapture: () => {},
  };
  const deps: HubDeps<FakeStream> = {
    rules,
    supported: () => true,
    capture: async (): Promise<Capture<FakeStream>> => {
      if (me.next === 'cancel') throw new Error('cancelled');
      const picked = me.next;
      return {
        stream: picked.stream,
        controllable: picked.controllable,
        onEnded: (listener) => {
          me.endCapture = listener;
        },
      };
    },
    release: (stream) => released.push(stream),
    onInput: (input) => inputs.push(input),
    onKey: (input) => keys.push(`${input.name}:${input.key}`),
  };
  me.hub = createShareHub<FakeStream>(deps);
  return me;
}

/** Joins two people: each is the other's connection. `ids` are how each knows the other in the call. */
function connect(a: Person, aCallsB: string, b: Person, bCallsA: string, opts: { open?: boolean } = {}) {
  const log: { from: 'a' | 'b'; message: ShareMessage }[] = [];
  let open = false;
  const linkTo = (from: 'a' | 'b'): ShareLink<FakeStream> => ({
    isOpen: () => open,
    send: (message) => {
      if (!open) return false;
      log.push({ from, message });
      if (from === 'a') b.hub.handleMessage(bCallsA, message);
      else a.hub.handleMessage(aCallsB, message);
      return true;
    },
    // Adding the picture to the connection makes it arrive on the other side's connection.
    addStream: (stream) => {
      if (from === 'a') b.hub.remoteStream(bCallsA, stream);
      else a.hub.remoteStream(aCallsB, stream);
      return { stream };
    },
    removeStream: () => {},
  });
  a.hub.addLink(aCallsB, aCallsB, linkTo('a'));
  b.hub.addLink(bCallsA, bCallsA, linkTo('b'));
  const setOpen = () => {
    open = true;
    a.hub.linkOpened(aCallsB);
    b.hub.linkOpened(bCallsA);
  };
  if (opts.open !== false) setOpen();
  return { log, setOpen };
}

const names = (state: { remote: { name: string } | null }) => state.remote?.name ?? null;

afterEach(() => mock.timers.reset());

describe('sharing a screen', () => {
  it('shows my screen to the person I am in the call with', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    assert.equal(ann.hub.getState().canShare, true);
    await ann.hub.startSharing();
    assert.equal(ann.hub.getState().sharing, true);
    assert.equal(ben.hub.getState().remote?.stream.id, 'screen-1');
    assert.equal(names(ben.hub.getState()), 'ann');
    assert.equal(ben.hub.getState().remote?.controllable, true);
  });

  it('does not take the call\'s own camera and voice for a screen', () => {
    const ann = person('x');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    ben.hub.remoteStream('ann', { id: 'camera' });
    assert.equal(ben.hub.getState().remote, null);
    assert.equal(ben.hub.isShareStream('camera'), false);
  });

  it('shows the screen when the picture arrives before the announcement too', () => {
    const ben = person('x');
    const ann = person('x');
    connect(ann, 'ben', ben, 'ann');
    ben.hub.remoteStream('ann', { id: 'late' });
    assert.equal(ben.hub.getState().remote, null);
    ben.hub.handleMessage('ann', { t: 'share', on: true, id: 'late', controllable: false });
    assert.equal(ben.hub.getState().remote?.stream.id, 'late');
  });

  it('ignores a screen announced by one person but sent by another', () => {
    const ben = person('x');
    const ann = person('x');
    const cat = person('x');
    connect(ann, 'ben', ben, 'ann');
    connect(cat, 'ben', ben, 'cat');
    ben.hub.handleMessage('ann', { t: 'share', on: true, id: 'ann-screen', controllable: false });
    ben.hub.remoteStream('cat', { id: 'ann-screen' });
    assert.equal(ben.hub.getState().remote, null);
  });

  it('only lets the person who announced a screen end it', () => {
    const ben = person('x');
    const ann = person('x');
    const cat = person('x');
    connect(ann, 'ben', ben, 'ann');
    connect(cat, 'ben', ben, 'cat');
    ben.hub.handleMessage('ann', { t: 'share', on: true, id: 's', controllable: false });
    ben.hub.remoteStream('ann', { id: 's' });
    ben.hub.handleMessage('cat', { t: 'share', on: false, id: 's' });
    assert.equal(ben.hub.getState().remote?.peer, 'ann');
    ben.hub.handleMessage('ann', { t: 'share', on: false, id: 's' });
    assert.equal(ben.hub.getState().remote, null);
  });

  it('stops for the viewer when I stop, and lets the browser release the capture', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    ann.hub.stopSharing();
    assert.equal(ann.hub.getState().sharing, false);
    assert.deepEqual(ann.released, [{ id: 'screen-1' }]);
    assert.equal(ben.hub.getState().remote, null);
  });

  it('stops when the browser\'s own "Stop sharing" bar is used', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    ann.endCapture();
    assert.equal(ann.hub.getState().sharing, false);
    assert.equal(ben.hub.getState().remote, null);
  });

  it('says so, and shares nothing, when the picker is cancelled', async () => {
    const ann = person('x');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    ann.next = 'cancel';
    await ann.hub.startSharing();
    assert.equal(ann.hub.getState().sharing, false);
    assert.match(ann.hub.getState().notice?.text ?? '', /did not start/);
  });

  it('names a refusal by the browser (blocked, or cancelled in the picker) in what it says', async () => {
    const hub = createShareHub<FakeStream>({
      rules,
      supported: () => true,
      capture: async () => {
        throw Object.assign(new Error('x'), { name: 'NotAllowedError' });
      },
      release: () => {},
    });
    const link: ShareLink<FakeStream> = { isOpen: () => true, send: () => true, addStream: () => ({}), removeStream: () => {} };
    hub.addLink('p', 'Pat', link);
    hub.handleMessage('p', { t: 'hi' });
    await hub.startSharing();
    assert.match(hub.getState().notice?.text ?? '', /cancelled, or this browser or page is not allowed/);
  });

  it('cannot start before a connection can carry it, and starts to share with one that opens later', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    const link = connect(ann, 'ben', ben, 'ann', { open: false });
    assert.equal(ann.hub.getState().canShare, false);
    await ann.hub.startSharing();
    assert.equal(ann.hub.getState().sharing, false);
    link.setOpen();
    assert.equal(ann.hub.getState().canShare, true);
    await ann.hub.startSharing();
    assert.equal(ben.hub.getState().remote?.stream.id, 'screen-1');
  });

  it('gives a person who joins the call later the screen that is already being shared', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    const cat = person('x');
    connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    connect(ann, 'cat', cat, 'ann');
    assert.equal(cat.hub.getState().remote?.stream.id, 'screen-1');
  });

  it('stops sharing when the last person leaves the call', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    ann.hub.removeLink('ben');
    assert.equal(ann.hub.getState().sharing, false);
    assert.equal(ann.released.length, 1);
  });
});

describe('taking control', () => {
  async function shared(controllable = true) {
    const ann = person('screen-1', controllable);
    const ben = person('x');
    const link = connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    return { ann, ben, link };
  }

  it('needs the sharer to say yes, and then lets the viewer point', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    assert.equal(ben.hub.getState().control.kind, 'asking');
    assert.equal(ann.hub.getState().control.kind, 'incoming');
    assert.equal(ann.hub.getState().controlName, 'ben');

    ann.hub.answerControl(true);
    assert.equal(ann.hub.getState().control.kind, 'controlled');
    assert.equal(ben.hub.getState().control.kind, 'controlling');

    ben.hub.sendPointer('move', 0.25, 0.5);
    assert.deepEqual(ann.hub.getCursor(), { x: 0.25, y: 0.5, name: 'ben' });
    assert.equal(ann.inputs.length, 0, 'a move only shows the pointer, it does not click');

    ben.hub.sendPointer('click', 0.1, 0.2);
    ben.hub.sendPointer('wheel', 0.3, 0.4, 0, 120);
    assert.deepEqual(ann.inputs, [
      { k: 'click', x: 0.1, y: 0.2, dx: 0, dy: 0, name: 'ben' },
      { k: 'wheel', x: 0.3, y: 0.4, dx: 0, dy: 120, name: 'ben' },
    ]);
  });

  it('types the controller\'s keys on the sharer\'s page, and only while allowed', async () => {
    const { ann, ben } = await shared();
    ben.hub.sendKey('a'); // not asked yet
    ben.hub.askControl();
    ben.hub.sendKey('b'); // asked, not allowed
    ann.hub.answerControl(true);
    ben.hub.sendKey('h');
    ben.hub.sendKey('Enter');
    ben.hub.sendKey('Control'); // never sent
    ann.hub.handleMessage('cat', { t: 'key', key: 'x' }); // from someone who is not the controller
    assert.deepEqual(ann.keys, ['ben:h', 'ben:Enter']);
    ben.hub.endControl();
    ben.hub.sendKey('z');
    assert.deepEqual(ann.keys, ['ben:h', 'ben:Enter']);
  });

  it('drops keys that arrive faster than a person can type', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    for (let i = 0; i < 200; i += 1) ann.hub.handleMessage('ben', { t: 'key', key: 'a' });
    assert.ok(ann.keys.length <= 40, `got ${ann.keys.length}`);
    assert.ok(ann.keys.length > 0);
  });

  it('does nothing until the sharer has said yes', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ben.hub.sendPointer('click', 0.5, 0.5);
    assert.equal(ann.inputs.length, 0);
    assert.equal(ann.hub.getCursor(), null);
    // and a pointer message forged by the viewer's side while only asking is dropped by the sharer as well
    ann.hub.handleMessage('ben', { t: 'ptr', k: 'click', x: 0.5, y: 0.5, dx: 0, dy: 0 });
    assert.equal(ann.inputs.length, 0);
  });

  it('tells the viewer when the sharer says no', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(false);
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().control.kind, 'none');
    assert.match(ben.hub.getState().notice?.text ?? '', /ann said no/);
  });

  it('is not offered for a screen that is not this tab', async () => {
    const { ann, ben } = await shared(false);
    assert.equal(ben.hub.getState().remote?.controllable, false);
    ben.hub.askControl();
    assert.equal(ben.hub.getState().control.kind, 'none', 'the viewer does not even ask');
    // a request forged anyway is refused by the sharer
    ann.hub.handleMessage('ben', { t: 'ask' });
    assert.equal(ann.hub.getState().control.kind, 'none');
  });

  it('is refused for someone who is not looking at a share at all', () => {
    const ann = person('x');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    ann.hub.handleMessage('ben', { t: 'ask' });
    assert.equal(ann.hub.getState().control.kind, 'none');
  });

  it('lets only one person at a time in', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    const cat = person('x');
    connect(ann, 'ben', ben, 'ann');
    connect(ann, 'cat', cat, 'ann');
    await ann.hub.startSharing();
    ben.hub.askControl();
    cat.hub.askControl();
    assert.equal(cat.hub.getState().control.kind, 'none', 'cat was told it is busy');
    assert.match(cat.hub.getState().notice?.text ?? '', /already handling/);
    ann.hub.answerControl(true);
    // cat tries to point anyway
    ann.hub.handleMessage('cat', { t: 'ptr', k: 'click', x: 0.5, y: 0.5, dx: 0, dy: 0 });
    assert.equal(ann.inputs.length, 0);
    ben.hub.sendPointer('click', 0.5, 0.5);
    assert.equal(ann.inputs.length, 1);
  });

  it('does not let a stranger end someone else\'s control', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    const cat = person('x');
    connect(ann, 'ben', ben, 'ann');
    connect(ann, 'cat', cat, 'ann');
    await ann.hub.startSharing();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ann.hub.handleMessage('cat', { t: 'end' });
    assert.equal(ann.hub.getState().control.kind, 'controlled');
  });

  it('ends when the viewer lets go, and the pointer disappears', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ben.hub.sendPointer('move', 0.5, 0.5);
    ben.hub.endControl();
    assert.equal(ben.hub.getState().control.kind, 'none');
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ann.hub.getCursor(), null);
    ben.hub.sendPointer('click', 0.5, 0.5);
    assert.equal(ann.inputs.length, 0);
  });

  it('ends when the sharer takes it back', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ann.hub.endControl();
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().control.kind, 'none');
  });

  it('ends when sharing stops', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ann.hub.stopSharing();
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().remote, null);
  });

  it('ends a request that is still waiting when sharing stops', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.stopSharing();
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().control.kind, 'none');
  });

  it('ends when the connection to the controller goes', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ann.hub.removeLink('ben');
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.equal(ann.hub.getCursor(), null);
  });

  it('ends for the viewer when the connection to the sharer goes', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    ben.hub.removeLink('ann');
    assert.equal(ben.hub.getState().control.kind, 'none');
    assert.equal(ben.hub.getState().remote, null);
  });

  it('gives up on a request nobody answers, on both sides', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { ann, ben } = await shared();
    ben.hub.askControl();
    mock.timers.tick(ASK_TIMEOUT_MS + 1);
    assert.equal(ben.hub.getState().control.kind, 'none');
    assert.equal(ann.hub.getState().control.kind, 'none');
    assert.match(ben.hub.getState().notice?.text ?? '', /did not answer/);
  });

  it('keeps the request alive until the timeout, not before', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { ann, ben } = await shared();
    ben.hub.askControl();
    mock.timers.tick(ASK_TIMEOUT_MS - 1000);
    assert.equal(ann.hub.getState().control.kind, 'incoming');
    ann.hub.answerControl(true);
    mock.timers.tick(ASK_TIMEOUT_MS * 2);
    assert.equal(ann.hub.getState().control.kind, 'controlled', 'a yes is not undone by the old timer');
  });

  it('drops clicks beyond the limit, and keeps the rest', async () => {
    const { ann, ben } = await shared();
    ben.hub.askControl();
    ann.hub.answerControl(true);
    for (let i = 0; i < MAX_CLICKS_PER_SECOND + 10; i += 1) {
      ann.hub.handleMessage('ben', { t: 'ptr', k: 'click', x: 0.5, y: 0.5, dx: 0, dy: 0 });
    }
    assert.equal(ann.inputs.length, MAX_CLICKS_PER_SECOND);
  });

  it('cannot be asked for by the person who is sharing', async () => {
    const { ann } = await shared();
    ann.hub.askControl();
    assert.equal(ann.hub.getState().control.kind, 'none');
  });
});

describe('a person whose SYPH has no screen sharing', () => {
  /** A connection that reports itself open (as a negotiated channel does) but whose other end has nothing listening. */
  function deafLink(sent: ShareMessage[] = []): ShareLink<FakeStream> {
    return { isOpen: () => true, send: (message) => (sent.push(message), true), addStream: () => ({}), removeStream: () => {} };
  }

  it('is not offered a screen until it has said hello, however open the channel is', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const ann = person('screen-1');
    const sent: ShareMessage[] = [];
    ann.hub.addLink('ben', 'Ben', deafLink(sent));
    ann.hub.linkOpened('ben');
    assert.equal(ann.hub.getState().canShare, false);
    assert.deepEqual(sent, [{ t: 'hi' }]);
  });

  it('keeps saying hello, a limited number of times, in case the first was lost', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const ann = person('screen-1');
    const sent: ShareMessage[] = [];
    ann.hub.addLink('ben', 'Ben', deafLink(sent));
    ann.hub.linkOpened('ben');
    for (let second = 0; second < 5; second += 1) mock.timers.tick(1000);
    assert.equal(sent.filter((m) => m.t === 'hi').length, 6);
    for (let second = 0; second < 120; second += 1) mock.timers.tick(1000);
    assert.ok(sent.length <= 32, `sent ${sent.length}`);
  });

  it('can share once it does say hello, and answers a hello once', () => {
    const ann = person('screen-1');
    const sent: ShareMessage[] = [];
    ann.hub.addLink('ben', 'Ben', deafLink(sent));
    ann.hub.linkOpened('ben');
    ann.hub.handleMessage('ben', { t: 'hi' });
    assert.equal(ann.hub.getState().canShare, true);
    ann.hub.handleMessage('ben', { t: 'hi' });
    assert.equal(sent.filter((m) => m.t === 'hi').length, 2); // the first of its own, and one answer
  });

  it('shows my screen to the ones who have the feature only', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    connect(ann, 'ben', ben, 'ann');
    const sentToCat: ShareMessage[] = [];
    ann.hub.addLink('cat', 'Cat', deafLink(sentToCat));
    ann.hub.linkOpened('cat');
    await ann.hub.startSharing();
    assert.equal(ben.hub.getState().remote?.stream.id, 'screen-1');
    assert.equal(sentToCat.some((m) => m.t === 'share'), false);
  });
});

describe('knowing that the screen arrived', () => {
  it('has the viewer confirm when the picture is showing', async () => {
    const ann = person('screen-1');
    const ben = person('x');
    const wire = connect(ann, 'ben', ben, 'ann');
    await ann.hub.startSharing();
    assert.ok(wire.log.some((entry) => entry.from === 'b' && entry.message.t === 'seen'));
    assert.equal(ann.hub.getState().notice, null);
  });

  it('tells the sharer, after a while, when the other side never shows it', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const ann = person('screen-1');
    // Someone who answers hello but shows nothing (an old build would not even do that; this is a screen that fails to arrive).
    const link: ShareLink<FakeStream> = { isOpen: () => true, send: () => true, addStream: () => ({}), removeStream: () => {} };
    ann.hub.addLink('ben', 'Ben', link);
    ann.hub.linkOpened('ben');
    ann.hub.handleMessage('ben', { t: 'hi' });
    await ann.hub.startSharing();
    assert.equal(ann.hub.getState().notice, null);
    mock.timers.tick(10001);
    assert.match(ann.hub.getState().notice?.text ?? '', /Ben has not received your screen/);
  });

  it('says nothing once it has been confirmed, or once sharing has stopped', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const ann = person('screen-1');
    const link: ShareLink<FakeStream> = { isOpen: () => true, send: () => true, addStream: () => ({}), removeStream: () => {} };
    ann.hub.addLink('ben', 'Ben', link);
    ann.hub.linkOpened('ben');
    ann.hub.handleMessage('ben', { t: 'hi' });
    await ann.hub.startSharing();
    ann.hub.handleMessage('ben', { t: 'seen', id: 'screen-1' });
    mock.timers.tick(20000);
    assert.equal(ann.hub.getState().notice, null);

    const cat = person('screen-2');
    cat.hub.addLink('dan', 'Dan', link);
    cat.hub.linkOpened('dan');
    cat.hub.handleMessage('dan', { t: 'hi' });
    await cat.hub.startSharing();
    cat.hub.stopSharing();
    mock.timers.tick(20000);
    assert.equal(cat.hub.getState().notice, null);
  });
});
