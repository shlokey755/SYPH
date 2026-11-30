import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { convexHull, polygonPoints, roundedPath, shapePath, shapePolygon } from '../../src/utils/shapeGeometry.ts';

const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) <= tolerance;
const bounds = (points: { x: number; y: number }[]) => ({
  minX: Math.min(...points.map((p) => p.x)),
  maxX: Math.max(...points.map((p) => p.x)),
  minY: Math.min(...points.map((p) => p.y)),
  maxY: Math.max(...points.map((p) => p.y)),
});
/** Every number in an SVG path, in order. */
const numbers = (path: string) => (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

describe('polygonPoints', () => {
  it('has as many corners as sides, all on the unit circle', () => {
    for (let sides = 3; sides <= 12; sides += 1) {
      const points = polygonPoints(sides);
      assert.equal(points.length, sides);
      for (const p of points) assert.ok(near(Math.hypot(p.x, p.y), 1), `${sides}`);
    }
  });

  it('points up with an odd number of sides', () => {
    for (const sides of [3, 5, 7, 9]) {
      const top = polygonPoints(sides).reduce((a, b) => (b.y < a.y ? b : a));
      assert.ok(near(top.x, 0) && near(top.y, -1), `${sides}`);
    }
  });

  it('has a flat top with an even number of sides, and a hexagon has pointed left and right ends', () => {
    const hexagon = polygonPoints(6);
    assert.ok(hexagon.some((p) => near(p.x, 1) && near(p.y, 0)));
    assert.ok(hexagon.some((p) => near(p.x, -1) && near(p.y, 0)));
    const top = hexagon.filter((p) => near(p.y, Math.min(...hexagon.map((q) => q.y))));
    assert.equal(top.length, 2);
    const square = polygonPoints(4);
    assert.ok(square.every((p) => near(Math.abs(p.x), Math.SQRT1_2) && near(Math.abs(p.y), Math.SQRT1_2)));
  });

  it('turns clockwise with the tilt', () => {
    const turned = polygonPoints(3, 120);
    const top = polygonPoints(3)[0];
    assert.ok(near(turned[2].x, top.x) && near(turned[2].y, top.y));
    const quarter = polygonPoints(5, 90);
    assert.ok(quarter.some((p) => near(p.x, 1) && near(p.y, 0)));
  });

  it('is never fewer than three corners', () => {
    assert.equal(polygonPoints(1).length, 3);
    assert.equal(polygonPoints(2.4).length, 3);
  });
});

describe('convexHull', () => {
  it('drops inner points, repeated points and points on an edge', () => {
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
      { x: 5, y: 0 },
      { x: 0, y: 0 },
    ]);
    assert.equal(hull.length, 4);
  });

  it('copes with too few points', () => {
    assert.deepEqual(convexHull([]), []);
    assert.equal(convexHull([{ x: 1, y: 1 }, { x: 1, y: 1 }]).length, 1);
  });
});

describe('shapePolygon', () => {
  it('fills its box exactly, for any size and number of sides', () => {
    for (const [w, h] of [[50, 50], [300, 40], [40, 300], [280, 190], [1, 1], [7, 90]]) {
      for (const sides of [3, 4, 5, 6, 7, 8, 12]) {
        for (const tilt of [0, 15, 45, 90]) {
          const points = shapePolygon(w, h, sides, tilt, 22);
          const b = bounds(points);
          assert.ok(near(b.minX, 0, 1e-6) && near(b.minY, 0, 1e-6), `${w}x${h} ${sides} ${tilt}`);
          assert.ok(near(b.maxX, w, 1e-6) && near(b.maxY, h, 1e-6), `${w}x${h} ${sides} ${tilt}`);
        }
      }
    }
  });

  it('is one whole polygon on a square part: a hexagon avatar has 6 corners, a pentagon 5', () => {
    assert.equal(shapePolygon(50, 50, 6, 0, 9999).length, 6);
    assert.equal(shapePolygon(50, 50, 5, 0, 9999).length, 5);
    assert.equal(shapePolygon(50, 50, 3, 0, 9999).length, 3);
    assert.equal(shapePolygon(50, 50, 12, 0, 9999).length, 12);
  });

  it('points a pentagon avatar up and a hexagon avatar left and right', () => {
    const pentagon = shapePolygon(60, 60, 5, 0, 9999);
    const top = pentagon.reduce((a, b) => (b.y < a.y ? b : a));
    assert.ok(near(top.x, 30, 1e-6) && near(top.y, 0, 1e-6));
    const hexagon = shapePolygon(60, 60, 6, 0, 9999);
    assert.ok(hexagon.some((p) => near(p.x, 0, 1e-6) && near(p.y, 30, 1e-6)));
    assert.ok(hexagon.some((p) => near(p.x, 60, 1e-6) && near(p.y, 30, 1e-6)));
  });

  it('is an elongated hexagon on a wide bubble: 6 corners, pointed ends, flat top and bottom', () => {
    const points = shapePolygon(300, 40, 6, 0, 22);
    assert.equal(points.length, 6);
    assert.ok(points.some((p) => near(p.x, 0, 1e-6) && near(p.y, 20, 1e-6)));
    assert.ok(points.some((p) => near(p.x, 300, 1e-6) && near(p.y, 20, 1e-6)));
    assert.equal(points.filter((p) => near(p.y, 0, 1e-6)).length, 2);
    assert.equal(points.filter((p) => near(p.y, 40, 1e-6)).length, 2);
  });

  it('is a rectangle with cut corners on a large card', () => {
    const points = shapePolygon(300, 400, 6, 0, 22);
    assert.ok(points.length > 4 && points.length <= 12);
    assert.ok(!points.some((p) => near(p.x, 0, 0.5) && near(p.y, 0, 0.5)), 'no sharp corner left at the top left');
    const b = bounds(points);
    assert.ok(near(b.maxX, 300, 1e-6) && near(b.maxY, 400, 1e-6));
  });

  it('is a plain rectangle with 4 sides', () => {
    const points = shapePolygon(120, 40, 4, 0, 22);
    assert.equal(points.length, 4);
    for (const corner of [[0, 0], [120, 0], [120, 40], [0, 40]]) {
      assert.ok(points.some((p) => near(p.x, corner[0], 1e-6) && near(p.y, corner[1], 1e-6)), String(corner));
    }
  });

  it('is symmetric: the centre of the corners is the centre of the box', () => {
    for (const [w, h, sides] of [[60, 60, 5], [300, 40, 8], [200, 120, 7]]) {
      const points = shapePolygon(w, h, sides, 0, 22);
      const bx = bounds(points);
      assert.ok(near((bx.minX + bx.maxX) / 2, w / 2, 1e-6));
      assert.ok(near((bx.minY + bx.maxY) / 2, h / 2, 1e-6));
    }
  });

  it('draws nothing for a box with no area, and a rectangle when the corner size is 0', () => {
    assert.deepEqual(shapePolygon(0, 40, 6, 0, 22), []);
    assert.deepEqual(shapePolygon(40, -1, 6, 0, 22), []);
    assert.deepEqual(shapePolygon(NaN, 40, 6, 0, 22), []);
    assert.equal(shapePolygon(80, 40, 6, 0, 0).length, 4);
  });
});

describe('roundedPath', () => {
  const square = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }];

  it('is straight lines for sharp corners', () => {
    assert.equal(roundedPath(square, 0), 'M0 0L40 0L40 40L0 40Z');
  });

  it('has one curve per corner when softened, and every point stays inside the box', () => {
    for (const softness of [0.1, 0.5, 1]) {
      const path = roundedPath(square, softness);
      assert.equal((path.match(/Q/g) ?? []).length, 4, String(softness));
      assert.ok(path.startsWith('M') && path.endsWith('Z'));
      for (const value of numbers(path)) assert.ok(value >= -1e-6 && value <= 40 + 1e-6, `${softness} ${value}`);
    }
  });

  it('starts each curve at the middle of an edge when fully soft', () => {
    const path = roundedPath(square, 1);
    assert.ok(path.startsWith('M20 0Q40 0 40 20') || path.startsWith('M0 20Q0 0 20 0'), path.slice(0, 30));
  });

  it('clamps the softness and gives nothing for fewer than three points', () => {
    assert.equal(roundedPath(square, -3), roundedPath(square, 0));
    assert.equal(roundedPath(square, 7), roundedPath(square, 1));
    assert.equal(roundedPath([], 0), '');
    assert.equal(roundedPath([{ x: 0, y: 0 }, { x: 1, y: 1 }], 0.5), '');
  });
});

describe('shapePath', () => {
  it('is closed and stays inside the box', () => {
    for (const [w, h, sides, tilt, softness] of [[60, 60, 6, 0, 0], [60, 60, 5, 30, 0.5], [300, 44, 6, 0, 1], [280, 190, 8, 20, 0.3]]) {
      const path = shapePath(w, h, sides, tilt, softness, 22);
      assert.ok(path.startsWith('M') && path.endsWith('Z'));
      const values = numbers(path);
      for (let i = 0; i < values.length; i += 2) {
        assert.ok(values[i] >= -1e-6 && values[i] <= w + 1e-6, `x ${values[i]}`);
        assert.ok(values[i + 1] >= -1e-6 && values[i + 1] <= h + 1e-6, `y ${values[i + 1]}`);
      }
    }
  });

  it('keeps clear of the edge by the inset, so a border drawn on the path is not cut off', () => {
    const values = numbers(shapePath(100, 50, 6, 0, 0, 24, 2));
    const xs = values.filter((_, i) => i % 2 === 0);
    const ys = values.filter((_, i) => i % 2 === 1);
    assert.ok(Math.min(...xs) >= 2 - 1e-6 && Math.max(...xs) <= 98 + 1e-6);
    assert.ok(Math.min(...ys) >= 2 - 1e-6 && Math.max(...ys) <= 48 + 1e-6);
  });

  it('is empty when there is no room', () => {
    assert.equal(shapePath(0, 0, 6, 0, 0, 22), '');
    assert.equal(shapePath(3, 3, 6, 0, 0, 22, 2), '');
  });
});
