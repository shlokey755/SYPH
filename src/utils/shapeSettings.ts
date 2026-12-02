/**
 * shapeSettings.ts
 * What the person chose for the look of the app's parts (Me tab > Silhouettes and Edges & angles). Pure logic, unit tested in Node.
 *
 * Six groups of parts each get one outline: square, circle, hexagon, pentagon, or "custom" (as many sides as the Edges & angles
 * section says). Three settings apply to all of them: how many sides "custom" has, how soft the corners are (0 is razor sharp) and
 * how far the polygons are turned. The default is what the app always looked like: every part a sharp square.
 *
 * What a part really draws is `resolveShape()`: a plain rectangle (drawn with a normal corner radius, cheap), an ellipse (a circle,
 * or a pill on wide parts) or a polygon (drawn as an SVG outline, see shapeGeometry.ts).
 *
 * Utils do not import each other by value (the Node tests load them one by one), so only types are imported here.
 */

import type { ViewStyle } from 'react-native';

export const SHAPE_GROUPS = ['avatars', 'messages', 'buttons', 'fields', 'cards', 'badges'] as const;
export type ShapeGroup = (typeof SHAPE_GROUPS)[number];

export const SHAPE_GROUP_LABELS: Record<ShapeGroup, string> = {
  avatars: 'Profile avatars',
  messages: 'Message bubbles',
  buttons: 'Buttons',
  fields: 'Text fields',
  cards: 'Cards and pop-ups',
  badges: 'Badges and chips',
};

export const SHAPE_KINDS = ['square', 'circle', 'hexagon', 'pentagon', 'custom'] as const;
export type ShapeKind = (typeof SHAPE_KINDS)[number];

export const SHAPE_KIND_LABELS: Record<ShapeKind, string> = {
  square: 'Square',
  circle: 'Circle',
  hexagon: 'Hexagon',
  pentagon: 'Pentagon',
  custom: 'Custom',
};

export const SIDES_MIN = 3;
export const SIDES_MAX = 12;
export const SOFTNESS_MAX = 100;
export const SOFTNESS_STEP = 5;
export const TILT_STEP = 5;

export interface ShapeSettings {
  kinds: Record<ShapeGroup, ShapeKind>;
  /** Sides of a "custom" outline, 3 to 12. */
  sides: number;
  /** How soft the corners are, 0 (sharp) to 100 (every corner fully rounded). */
  softness: number;
  /** How far polygons are turned, 0 to 359 degrees clockwise. */
  tilt: number;
}

export const defaultShapes = (): ShapeSettings => ({
  kinds: { avatars: 'square', messages: 'square', buttons: 'square', fields: 'square', cards: 'square', badges: 'square' },
  sides: 6,
  softness: 0,
  tilt: 0,
});

const isKind = (value: unknown): value is ShapeKind => typeof value === 'string' && (SHAPE_KINDS as readonly string[]).includes(value);

function numberOf(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
}

function clampedInt(value: unknown, min: number, max: number, fallback: number): number {
  const number = numberOf(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback;
}

/** Settings read back from storage or a profile. Anything missing or unreadable falls back to the default for that one field. */
export function shapesOf(value: unknown): ShapeSettings {
  const base = defaultShapes();
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const rawKinds = raw.kinds && typeof raw.kinds === 'object' && !Array.isArray(raw.kinds) ? (raw.kinds as Record<string, unknown>) : {};
  for (const group of SHAPE_GROUPS) if (isKind(rawKinds[group])) base.kinds[group] = rawKinds[group];
  base.sides = clampedInt(raw.sides, SIDES_MIN, SIDES_MAX, base.sides);
  base.softness = clampedInt(raw.softness, 0, SOFTNESS_MAX, base.softness);
  const tilt = numberOf(raw.tilt);
  base.tilt = Number.isFinite(tilt) ? ((Math.round(tilt) % 360) + 360) % 360 : base.tilt;
  return base;
}

/**
 * The settings saved on a profile: the settings, `null` when the person went back to the plain look, and `undefined` when the
 * profile has no such field (an account that never used the sections) or holds something that is not an object.
 */
export function profileShapesOf(value: unknown): ShapeSettings | null | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return shapesOf(value);
}

export function sameShapes(a: ShapeSettings, b: ShapeSettings): boolean {
  return (
    a.sides === b.sides &&
    a.softness === b.softness &&
    a.tilt === b.tilt &&
    SHAPE_GROUPS.every((group) => a.kinds[group] === b.kinds[group])
  );
}

export const isDefaultShapes = (settings: ShapeSettings): boolean => sameShapes(settings, defaultShapes());

export interface ResolvedShape {
  /** `rect`: a rectangle with an ordinary corner radius. `ellipse`: a circle, or a pill on a wide part. `polygon`: an SVG outline. */
  kind: 'rect' | 'ellipse' | 'polygon';
  /** Sides of the polygon (4 for a rectangle, 0 for an ellipse). */
  sides: number;
  /** Degrees clockwise, polygons only. */
  tilt: number;
  /** 0 (sharp) to 1 (fully rounded). */
  softness: number;
}

/** What one group of parts draws, from the settings. */
export function resolveShape(settings: ShapeSettings, group: ShapeGroup): ResolvedShape {
  const kind = settings.kinds[group];
  const softness = settings.softness / 100;
  if (kind === 'square') return { kind: 'rect', sides: 4, tilt: 0, softness };
  if (kind === 'circle') return { kind: 'ellipse', sides: 0, tilt: 0, softness: 1 };
  const sides = kind === 'hexagon' ? 6 : kind === 'pentagon' ? 5 : settings.sides;
  // A 4-sided outline that is not turned (or turned a quarter) is just a rectangle: draw it the cheap way.
  if (sides === 4 && settings.tilt % 90 === 0) return { kind: 'rect', sides: 4, tilt: 0, softness };
  return { kind: 'polygon', sides, tilt: settings.tilt, softness };
}

/** The most a rectangle's corner is rounded at 100% softness, per group (a corner never takes more than half the part). */
const RADIUS_CAP: Record<ShapeGroup, number> = { avatars: 24, messages: 22, buttons: 24, fields: 24, cards: 22, badges: 12 };

/** The size of a polygon's corner shapes, per group. Avatars and badges are one whole polygon; the rest are chamfered rectangles. */
export const POLYGON_CORNER: Record<ShapeGroup, number> = { avatars: 9999, messages: 22, buttons: 24, fields: 24, cards: 22, badges: 9999 };

/**
 * The corner radius a plain View gets. `minSide` is the part's shorter side when it is known from its style; with it a corner
 * never takes more than half the part, so softness 100 on an avatar is a circle.
 */
export function cornerRadius(shape: ResolvedShape, group: ShapeGroup, minSide?: number): number {
  if (shape.kind === 'ellipse') return 9999;
  if (shape.kind !== 'rect') return 0;
  const known = typeof minSide === 'number' && minSide > 0;
  const cap = known ? Math.min(RADIUS_CAP[group], minSide / 2) : RADIUS_CAP[group];
  return Math.round(shape.softness * (group === 'avatars' && known ? minSide / 2 : cap));
}

/** Extra padding at the left and right of parts that hold text, so the text keeps clear of cut or rounded corners. */
export function shapePadding(shape: ResolvedShape, group: ShapeGroup): number {
  if (group !== 'messages' && group !== 'buttons' && group !== 'fields') return 0;
  if (shape.kind === 'ellipse') return 6;
  if (shape.kind === 'polygon') return 8;
  return 0;
}

const styleNumber = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** The shorter side of a part, when its style fixes both sides (or one of them, as an avatar's size usually is). */
function knownMinSide(style: ViewStyle): number | undefined {
  const width = styleNumber(style.width);
  const height = styleNumber(style.height);
  if (width !== undefined && height !== undefined) return Math.min(width, height);
  return width ?? height;
}

/**
 * The style a part is drawn with once its outline is chosen (see components/shapes/Shaped.tsx).
 * - A rectangle or an ellipse is a normal View with a corner radius.
 * - A polygon cannot be a View, so the View keeps its size, padding and border width (nothing moves) but loses its fill and border
 *   colour; the polygon is drawn behind its children as an SVG outline with those same colours (`outlineOf` in shapeGeometry.ts).
 * - Parts that hold text get a little extra side padding when their corners are cut or rounded.
 */
export function shapedStyle(style: ViewStyle, shape: ResolvedShape, group: ShapeGroup): ViewStyle {
  const result: ViewStyle = { ...style };
  const extra = shapePadding(shape, group);
  if (extra > 0) {
    const fallback = styleNumber(style.paddingHorizontal) ?? styleNumber(style.padding) ?? 0;
    result.paddingLeft = (styleNumber(style.paddingLeft) ?? fallback) + extra;
    result.paddingRight = (styleNumber(style.paddingRight) ?? fallback) + extra;
  }
  if (shape.kind === 'polygon') {
    result.backgroundColor = 'transparent';
    result.borderColor = 'transparent';
    result.borderRadius = 0;
  } else {
    result.borderRadius = cornerRadius(shape, group, knownMinSide(style));
  }
  return result;
}
