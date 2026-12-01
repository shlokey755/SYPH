/**
 * shapeGeometry.ts
 * The drawing maths for polygon outlines (Me tab > Silhouettes). Pure logic, unit tested in Node; the SVG itself is drawn by
 * components/shapes/Shaped.tsx.
 *
 * One rule makes every part work, whatever its size: a part is drawn as the convex hull of four small regular polygons, one in
 * each corner of its box. On a square avatar the four coincide and the part is one whole polygon. On a wide bubble or button the
 * two at each end are joined, so a hexagon becomes an elongated hexagon with pointed ends. On a large card the corner polygons
 * are small, so the card is a rectangle with cut corners. The hull is then stretched to fill the box exactly (the polygon never
 * pokes out of, or stops short of, where the part's layout says it is).
 *
 * Orientation: a polygon with an odd number of sides points up (a pentagon looks like a house), one with an even number has a flat
 * top (a hexagon has pointed left and right ends). `tilt` turns it clockwise from there.
 *
 * Corners are softened with a quadratic curve through each vertex, from a point on each neighbouring edge. Softness 0 is a sharp
 * vertex, 1 leaves the middle of every edge as the start of the curve.
 *
 * Utils do not import each other by value, so only types are imported here.
 */

import type { ViewStyle } from 'react-native';
import type { ResolvedShape } from './shapeSettings';

export interface Point {
  x: number;
  y: number;
}

const EPSILON = 1e-6;

/** The corners of a regular polygon on the unit circle, in order, in screen coordinates (y grows downwards). */
export function polygonPoints(sides: number, tilt = 0): Point[] {
  const count = Math.max(3, Math.round(sides));
  const first = -90 + (count % 2 === 0 ? 180 / count : 0);
  return Array.from({ length: count }, (_, index) => {
    const angle = ((first + tilt + (360 * index) / count) * Math.PI) / 180;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

const cross = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The convex hull (Andrew's monotone chain). Repeated points and points on a straight edge are left out. */
export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const unique = sorted.filter((p, index) => index === 0 || Math.abs(p.x - sorted[index - 1].x) > EPSILON || Math.abs(p.y - sorted[index - 1].y) > EPSILON);
  if (unique.length < 3) return unique;
  const build = (input: Point[]): Point[] => {
    const chain: Point[] = [];
    for (const p of input) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= EPSILON) chain.pop();
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...build(unique), ...build([...unique].reverse())];
}

/**
 * The outline of a part `width` by `height` with `sides` sides, as the hull of four corner polygons of size `corner` (never more
 * than half of either side), stretched to fill the box exactly. Empty when the box has no area.
 */
export function shapePolygon(width: number, height: number, sides: number, tilt: number, corner: number): Point[] {
  if (!(width > 0) || !(height > 0)) return [];
  const size = Math.max(0, Math.min(width / 2, height / 2, corner));
  const unit = polygonPoints(sides, tilt);
  const centres: Point[] = [
    { x: size, y: size },
    { x: width - size, y: size },
    { x: width - size, y: height - size },
    { x: size, y: height - size },
  ];
  const hull = convexHull(centres.flatMap((c) => unit.map((u) => ({ x: c.x + u.x * size, y: c.y + u.y * size }))));
  const xs = hull.map((p) => p.x);
  const ys = hull.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scaleX = maxX - minX > EPSILON ? width / (maxX - minX) : 1;
  const scaleY = maxY - minY > EPSILON ? height / (maxY - minY) : 1;
  return hull.map((p) => ({ x: (p.x - minX) * scaleX, y: (p.y - minY) * scaleY }));
}

const num = (value: number): string => String(Math.round(value * 100) / 100);

const towards = (from: Point, to: Point, distance: number): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length < EPSILON ? from : { x: from.x + ((to.x - from.x) * distance) / length, y: from.y + ((to.y - from.y) * distance) / length };
};

/** An SVG path through the points, with corners softened (0 sharp, 1 fully rounded). Empty for fewer than three points. */
export function roundedPath(points: Point[], softness: number): string {
  const count = points.length;
  if (count < 3) return '';
  const soft = Math.min(1, Math.max(0, softness));
  if (soft === 0) return `M${points.map((p) => `${num(p.x)} ${num(p.y)}`).join('L')}Z`;
  let path = '';
  points.forEach((corner, index) => {
    const before = points[(index + count - 1) % count];
    const after = points[(index + 1) % count];
    const reach = soft * 0.5 * Math.min(Math.hypot(before.x - corner.x, before.y - corner.y), Math.hypot(after.x - corner.x, after.y - corner.y));
    const start = towards(corner, before, reach);
    const end = towards(corner, after, reach);
    path += `${index === 0 ? 'M' : 'L'}${num(start.x)} ${num(start.y)}Q${num(corner.x)} ${num(corner.y)} ${num(end.x)} ${num(end.y)}`;
  });
  return `${path}Z`;
}

/**
 * The path of a polygon part. `inset` keeps a stroke of twice that width inside the box (half the border width), so the outline
 * is not cut off at the part's edge. Empty when there is nothing to draw.
 */
export function shapePath(width: number, height: number, sides: number, tilt: number, softness: number, corner: number, inset = 0): string {
  const gap = Math.max(0, inset);
  const points = shapePolygon(width - 2 * gap, height - 2 * gap, sides, tilt, corner).map((p) => ({ x: p.x + gap, y: p.y + gap }));
  return roundedPath(points, softness);
}

/** What the SVG behind a polygon part draws. */
export interface Outline {
  /** SVG path of the polygon. */
  path: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

/**
 * The polygon to draw behind a part of this size with this style (its background, border colour and border width), or null for a
 * part that is not a polygon or has no size yet. `corner` is the size of the polygon's corner shapes (POLYGON_CORNER).
 */
export function outlineOf(style: ViewStyle, shape: ResolvedShape, corner: number, size: { width: number; height: number } | null): Outline | null {
  if (shape.kind !== 'polygon' || !size) return null;
  const borderWidth = typeof style.borderWidth === 'number' && Number.isFinite(style.borderWidth) ? style.borderWidth : 0;
  const path = shapePath(size.width, size.height, shape.sides, shape.tilt, shape.softness, corner, borderWidth / 2);
  if (!path) return null;
  const fill = typeof style.backgroundColor === 'string' ? style.backgroundColor : undefined;
  const stroke = typeof style.borderColor === 'string' ? style.borderColor : undefined;
  return {
    path,
    fill: fill && fill !== 'transparent' ? fill : 'none',
    stroke: borderWidth > 0 && stroke ? stroke : 'none',
    strokeWidth: borderWidth,
  };
}
