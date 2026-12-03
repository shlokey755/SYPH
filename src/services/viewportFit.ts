/**
 * viewportFit.ts
 * Keeps the app above the on-screen keyboard on an iPhone or iPad (web only; app/_layout.web.tsx installs it).
 *
 * When the keyboard opens, iOS does not shrink the page: it leaves the page as tall as it was, covers the bottom of it, and slides
 * the visible part (the "visual viewport") up until the box being typed in shows. In a chat that pushes the title bar off the top
 * of the screen and leaves the message list as tall as before. While somebody is typing and the keyboard is up, this sizes the app
 * to the visible part and holds it at the top of that part instead, so the title stays, the list shrinks, and the message box sits
 * right above the keyboard. Every other time it does nothing, and it does nothing at all in a browser without a visual viewport.
 */

/** A smaller difference than this between the page and the visible part is the browser's own bars, not a keyboard. */
export const KEYBOARD_MIN = 120;

export interface FitInput {
  /** The height of the page (`window.innerHeight`). */
  layoutHeight: number;
  /** The height of the part of it that can be seen (`visualViewport.height`). */
  height: number;
  /** How far down the page the visible part starts (`visualViewport.offsetTop`). */
  offsetTop: number;
  /** 1, unless the person has pinched the page bigger (`visualViewport.scale`). */
  scale: number;
  /** A text box has the focus. */
  typing: boolean;
}

export interface Fit {
  height: number;
  top: number;
}

/** The size and place to give the app, or null when it should keep its normal size. */
export function fitFor(input: FitInput): Fit | null {
  if (!input.typing) return null;
  // While the page is pinched bigger the visible part is small for another reason.
  if (Math.abs(input.scale - 1) > 0.01) return null;
  if (!(input.height > 0) || input.layoutHeight - input.height < KEYBOARD_MIN) return null;
  return { height: Math.round(input.height), top: Math.max(0, Math.round(input.offsetTop)) };
}

/** A text box, a text area, or anything the person can type into. */
export function isTypingTarget(element: { tagName?: string; isContentEditable?: boolean; type?: string } | null | undefined): boolean {
  if (!element) return false;
  if (element.isContentEditable) return true;
  const tag = (element.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  return !['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'image', 'color'].includes((element.type ?? 'text').toLowerCase());
}

export interface FitWindow {
  innerHeight: number;
  visualViewport?: {
    height: number;
    offsetTop: number;
    scale: number;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  } | null;
  document: {
    activeElement: { tagName?: string; isContentEditable?: boolean; type?: string } | null;
    getElementById(id: string): { style: { height: string; transform: string } } | null;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  requestAnimationFrame(callback: () => void): number;
  cancelAnimationFrame(handle: number): void;
}

/** Starts watching. Returns a function that stops, and puts the app back to its normal size. */
export function installViewportFit(win: FitWindow, rootId = 'root'): () => void {
  const visual = win.visualViewport;
  if (!visual) return () => {};
  let frame = 0;
  let applied = false;

  const reset = () => {
    const root = win.document.getElementById(rootId);
    if (root && applied) {
      root.style.height = '';
      root.style.transform = '';
    }
    applied = false;
  };

  const apply = () => {
    frame = 0;
    const root = win.document.getElementById(rootId);
    if (!root) return;
    const fit = fitFor({
      layoutHeight: win.innerHeight,
      height: visual.height,
      offsetTop: visual.offsetTop,
      scale: visual.scale,
      typing: isTypingTarget(win.document.activeElement),
    });
    if (fit) {
      root.style.height = `${fit.height}px`;
      root.style.transform = `translateY(${fit.top}px)`;
      applied = true;
    } else {
      reset();
    }
  };

  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(apply);
  };

  visual.addEventListener('resize', schedule);
  visual.addEventListener('scroll', schedule);
  win.document.addEventListener('focusin', schedule);
  win.document.addEventListener('focusout', schedule);

  return () => {
    visual.removeEventListener('resize', schedule);
    visual.removeEventListener('scroll', schedule);
    win.document.removeEventListener('focusin', schedule);
    win.document.removeEventListener('focusout', schedule);
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    reset();
  };
}
