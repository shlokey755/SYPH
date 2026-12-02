import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fitFor, installViewportFit, isTypingTarget, KEYBOARD_MIN, type FitWindow } from '../../src/services/viewportFit.ts';

const base = { layoutHeight: 800, height: 450, offsetTop: 0, scale: 1, typing: true };

describe('fitFor', () => {
  it('sizes the app to what can be seen while somebody types with the keyboard up', () => {
    assert.deepEqual(fitFor(base), { height: 450, top: 0 });
    assert.deepEqual(fitFor({ ...base, offsetTop: 119.6 }), { height: 450, top: 120 }, 'it follows the page as iOS slides it up');
  });

  it('leaves the app alone when nobody is typing', () => {
    assert.equal(fitFor({ ...base, typing: false }), null);
  });

  it('leaves the app alone when the visible part is only a little smaller: those are the browser\'s bars', () => {
    assert.equal(fitFor({ ...base, height: 800 - KEYBOARD_MIN + 1 }), null);
    assert.deepEqual(fitFor({ ...base, height: 800 - KEYBOARD_MIN }), { height: 680, top: 0 });
  });

  it('leaves the app alone while the page is pinched bigger', () => {
    assert.equal(fitFor({ ...base, scale: 2 }), null);
    assert.equal(fitFor({ ...base, scale: 0.5 }), null);
    assert.ok(fitFor({ ...base, scale: 1.004 }));
  });

  it('ignores a size that makes no sense', () => {
    assert.equal(fitFor({ ...base, height: 0 }), null);
    assert.equal(fitFor({ ...base, height: Number.NaN }), null);
    assert.equal(fitFor({ ...base, offsetTop: -30 })?.top, 0);
  });
});

describe('isTypingTarget', () => {
  it('is true for things that take typing and false for the rest', () => {
    assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
    assert.equal(isTypingTarget({ tagName: 'input' }), true);
    assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'password' }), true);
    assert.equal(isTypingTarget({ tagName: 'TEXTAREA' }), true);
    assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
    assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
    assert.equal(isTypingTarget({ tagName: 'INPUT', type: 'range' }), false);
    assert.equal(isTypingTarget({ tagName: 'BUTTON' }), false);
    assert.equal(isTypingTarget(null), false);
    assert.equal(isTypingTarget(undefined), false);
  });
});

/** A window with a visual viewport and a root element, and the means to move the viewport and let the frames run. */
function screen(options: { visual?: boolean } = {}) {
  const visualListeners = new Map<string, Set<() => void>>();
  const documentListeners = new Map<string, Set<() => void>>();
  const frames: (() => void)[] = [];
  const root = { style: { height: '', transform: '' } };
  const state = { innerHeight: 800, height: 800, offsetTop: 0, scale: 1, active: null as { tagName?: string; type?: string } | null, hasRoot: true };
  const on = (map: Map<string, Set<() => void>>) => ({
    add: (type: string, listener: () => void) => void (map.get(type) ?? map.set(type, new Set()).get(type)!).add(listener),
    remove: (type: string, listener: () => void) => void map.get(type)?.delete(listener),
  });
  const win: FitWindow = {
    get innerHeight() {
      return state.innerHeight;
    },
    visualViewport:
      options.visual === false
        ? null
        : {
            get height() {
              return state.height;
            },
            get offsetTop() {
              return state.offsetTop;
            },
            get scale() {
              return state.scale;
            },
            addEventListener: on(visualListeners).add,
            removeEventListener: on(visualListeners).remove,
          },
    document: {
      get activeElement() {
        return state.active;
      },
      getElementById: (id) => (id === 'root' && state.hasRoot ? root : null),
      addEventListener: on(documentListeners).add,
      removeEventListener: on(documentListeners).remove,
    },
    requestAnimationFrame: (callback) => frames.push(callback),
    cancelAnimationFrame: (handle) => void (frames[handle - 1] = () => {}),
  };
  const fire = (map: Map<string, Set<() => void>>, type: string) => map.get(type)?.forEach((listener) => listener());
  return {
    win,
    root,
    state,
    visual: (type: string) => fire(visualListeners, type),
    doc: (type: string) => fire(documentListeners, type),
    frame: () => frames.splice(0).forEach((run) => run()),
    pending: () => frames.length,
    listeners: () => [...visualListeners.values(), ...documentListeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

describe('installViewportFit', () => {
  it('holds the app above the keyboard while typing, and puts it back when the keyboard goes', () => {
    const s = screen();
    installViewportFit(s.win);

    // The keyboard comes up and iOS slides the page.
    s.state.active = { tagName: 'TEXTAREA' };
    s.doc('focusin');
    s.state.height = 430;
    s.state.offsetTop = 120;
    s.visual('resize');
    s.visual('scroll');
    assert.equal(s.pending(), 1, 'the two events share one frame');
    s.frame();
    assert.equal(s.root.style.height, '430px');
    assert.equal(s.root.style.transform, 'translateY(120px)');

    // It keeps up as the visible part moves.
    s.state.offsetTop = 90;
    s.visual('scroll');
    s.frame();
    assert.equal(s.root.style.transform, 'translateY(90px)');

    // The keyboard is put away.
    s.state.active = null;
    s.state.height = 800;
    s.state.offsetTop = 0;
    s.doc('focusout');
    s.visual('resize');
    s.frame();
    assert.equal(s.root.style.height, '');
    assert.equal(s.root.style.transform, '');
  });

  it('does not touch the app when a box has the focus but no keyboard came up (a computer, a hardware keyboard)', () => {
    const s = screen();
    installViewportFit(s.win);
    s.state.active = { tagName: 'INPUT', type: 'text' };
    s.doc('focusin');
    s.frame();
    assert.equal(s.root.style.height, '');
    assert.equal(s.root.style.transform, '');
  });

  it('does not touch the app while the page is pinched bigger', () => {
    const s = screen();
    installViewportFit(s.win);
    s.state.active = { tagName: 'INPUT' };
    s.state.height = 300;
    s.state.scale = 2;
    s.visual('resize');
    s.frame();
    assert.equal(s.root.style.height, '');
  });

  it('copes with the root not being there', () => {
    const s = screen();
    s.state.hasRoot = false;
    installViewportFit(s.win);
    s.state.active = { tagName: 'INPUT' };
    s.state.height = 400;
    s.doc('focusin');
    assert.doesNotThrow(() => s.frame());
  });

  it('stops, and puts the app back, when it is told to stop', () => {
    const s = screen();
    const stop = installViewportFit(s.win);
    s.state.active = { tagName: 'INPUT' };
    s.state.height = 400;
    s.visual('resize');
    s.frame();
    assert.equal(s.root.style.height, '400px');
    s.visual('resize');
    assert.equal(s.pending(), 1);
    stop();
    assert.equal(s.root.style.height, '');
    assert.equal(s.root.style.transform, '');
    assert.equal(s.listeners(), 0);
    s.frame();
    assert.equal(s.root.style.height, '', 'the frame that was waiting did nothing');
  });

  it('does nothing in a browser without a visual viewport', () => {
    const s = screen({ visual: false });
    const stop = installViewportFit(s.win);
    assert.equal(s.listeners(), 0);
    assert.doesNotThrow(stop);
  });
});
