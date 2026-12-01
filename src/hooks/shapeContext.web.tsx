/**
 * shapeContext.web.tsx
 * The outline settings in a browser: none. Every part is the plain sharp square of the parchment look, always. The outlines
 * chosen on the phone (Silhouettes, Edges & angles) belong to the phone.
 * Nothing is chosen, stored or synced: there is no provider work, no device copy and no read of the profile, and `useShape()` hands
 * back the same plain outline every time, which is safe in dependency lists. The outlines saved on the person's profile are left
 * for the phone.
 * It exports what shapeContext.tsx exports (tests/unit/shapesWeb.test.ts checks it). A phone never loads this file.
 */

import React from 'react';
import { ResolvedShape, SHAPE_GROUPS, ShapeGroup, ShapeKind, ShapeSettings, defaultShapes, resolveShape } from '../utils/shapeSettings';

export const ShapeProvider = ({ children }: { children: React.ReactNode }) => <>{children}</>;

const PLAIN = defaultShapes();
const PLAIN_SHAPES = Object.fromEntries(SHAPE_GROUPS.map((group) => [group, resolveShape(PLAIN, group)])) as Record<ShapeGroup, ResolvedShape>;

// The same shape as the phone's context, so the settings sections (which a browser never shows) still type-check.
interface ShapeContextType {
  settings: ShapeSettings;
  setKind: (group: ShapeGroup, kind: ShapeKind) => void;
  setSides: (sides: number) => void;
  setSoftness: (softness: number) => void;
  setTilt: (tilt: number) => void;
  reset: () => void;
}

const noop = () => {};
const NO_SHAPES: ShapeContextType = {
  settings: PLAIN,
  setKind: noop,
  setSides: noop,
  setSoftness: noop,
  setTilt: noop,
  reset: noop,
};

export const useShapes = () => NO_SHAPES;

export function useShape(group: ShapeGroup): ResolvedShape {
  return PLAIN_SHAPES[group];
}
