import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SHAPE_GROUPS,
  SHAPE_GROUP_LABELS,
  SHAPE_KINDS,
  SHAPE_KIND_LABELS,
  cornerRadius,
  defaultShapes,
  isDefaultShapes,
  profileShapesOf,
  resolveShape,
  sameShapes,
  shapePadding,
  shapesOf,
} from '../../src/utils/shapeSettings.ts';

describe('the default look', () => {
  it('is every part a sharp square, the way the app always looked', () => {
    const settings = defaultShapes();
    for (const group of SHAPE_GROUPS) assert.equal(settings.kinds[group], 'square', group);
    assert.equal(settings.softness, 0);
    assert.equal(settings.tilt, 0);
    assert.ok(isDefaultShapes(settings));
    for (const group of SHAPE_GROUPS) {
      const shape = resolveShape(settings, group);
      assert.equal(shape.kind, 'rect');
      assert.equal(cornerRadius(shape, group, 40), 0);
      assert.equal(shapePadding(shape, group), 0);
    }
  });

  it('is a new object every time, so nobody can change the default by accident', () => {
    const a = defaultShapes();
    a.kinds.avatars = 'circle';
    assert.equal(defaultShapes().kinds.avatars, 'square');
  });

  it('has a name for every group and every outline', () => {
    for (const group of SHAPE_GROUPS) assert.ok(SHAPE_GROUP_LABELS[group].length > 0, group);
    for (const kind of SHAPE_KINDS) assert.ok(SHAPE_KIND_LABELS[kind].length > 0, kind);
    assert.ok(Object.values(SHAPE_GROUP_LABELS).every((label) => !/shape/i.test(label)));
  });
});

describe('shapesOf: settings read back from storage', () => {
  it('keeps good values', () => {
    const settings = shapesOf({ kinds: { avatars: 'hexagon', messages: 'pentagon', buttons: 'circle', fields: 'custom' }, sides: 8, softness: 40, tilt: 15 });
    assert.equal(settings.kinds.avatars, 'hexagon');
    assert.equal(settings.kinds.messages, 'pentagon');
    assert.equal(settings.kinds.buttons, 'circle');
    assert.equal(settings.kinds.fields, 'custom');
    assert.equal(settings.kinds.cards, 'square');
    assert.deepEqual([settings.sides, settings.softness, settings.tilt], [8, 40, 15]);
  });

  it('falls back to the default for anything unreadable, one field at a time', () => {
    for (const bad of [undefined, null, 5, 'x', [], true]) assert.ok(isDefaultShapes(shapesOf(bad)), String(bad));
    const settings = shapesOf({ kinds: { avatars: 'star', messages: 'hexagon', nonsense: 'circle' }, sides: 'many', softness: NaN, tilt: {} });
    assert.equal(settings.kinds.avatars, 'square');
    assert.equal(settings.kinds.messages, 'hexagon');
    assert.deepEqual([settings.sides, settings.softness, settings.tilt], [6, 0, 0]);
    assert.ok(!('nonsense' in settings.kinds));
  });

  it('keeps numbers inside their range, whole, and turns the tilt into 0 to 359', () => {
    assert.equal(shapesOf({ sides: 1 }).sides, 3);
    assert.equal(shapesOf({ sides: 99 }).sides, 12);
    assert.equal(shapesOf({ sides: 7.6 }).sides, 8);
    assert.equal(shapesOf({ sides: '9' }).sides, 9);
    assert.equal(shapesOf({ softness: -20 }).softness, 0);
    assert.equal(shapesOf({ softness: 250 }).softness, 100);
    assert.equal(shapesOf({ tilt: 360 }).tilt, 0);
    assert.equal(shapesOf({ tilt: -30 }).tilt, 330);
    assert.equal(shapesOf({ tilt: 725 }).tilt, 5);
  });

  it('survives a round trip through JSON', () => {
    const settings = shapesOf({ kinds: { cards: 'custom', badges: 'circle' }, sides: 5, softness: 60, tilt: 30 });
    assert.ok(sameShapes(shapesOf(JSON.parse(JSON.stringify(settings))), settings));
  });
});

describe('profileShapesOf: settings saved on a profile', () => {
  it('tells "back to the plain look" (null) from "never saved" (undefined)', () => {
    assert.equal(profileShapesOf(null), null);
    assert.equal(profileShapesOf(undefined), undefined);
    assert.equal(profileShapesOf('hexagon'), undefined);
    assert.equal(profileShapesOf(5), undefined);
    assert.equal(profileShapesOf([]), undefined);
    assert.equal(profileShapesOf({ sides: 7 })?.sides, 7);
  });
});

describe('sameShapes', () => {
  it('compares every field', () => {
    const a = defaultShapes();
    assert.ok(sameShapes(a, defaultShapes()));
    for (const change of [
      (s: ReturnType<typeof defaultShapes>) => (s.kinds.badges = 'circle'),
      (s: ReturnType<typeof defaultShapes>) => (s.sides = 7),
      (s: ReturnType<typeof defaultShapes>) => (s.softness = 5),
      (s: ReturnType<typeof defaultShapes>) => (s.tilt = 5),
    ]) {
      const b = defaultShapes();
      change(b);
      assert.ok(!sameShapes(a, b));
      assert.ok(!isDefaultShapes(b));
    }
  });
});

describe('resolveShape', () => {
  it('draws square as a rectangle, with the shared softness', () => {
    const settings = shapesOf({ softness: 50, tilt: 40, sides: 9 });
    assert.deepEqual(resolveShape(settings, 'avatars'), { kind: 'rect', sides: 4, tilt: 0, softness: 0.5 });
  });

  it('draws circle as an ellipse, whatever the softness', () => {
    const settings = shapesOf({ kinds: { messages: 'circle' }, softness: 0 });
    assert.deepEqual(resolveShape(settings, 'messages'), { kind: 'ellipse', sides: 0, tilt: 0, softness: 1 });
  });

  it('draws hexagon, pentagon and custom as polygons with the shared tilt and softness', () => {
    const settings = shapesOf({ kinds: { avatars: 'hexagon', messages: 'pentagon', buttons: 'custom' }, sides: 9, softness: 20, tilt: 10 });
    assert.deepEqual(resolveShape(settings, 'avatars'), { kind: 'polygon', sides: 6, tilt: 10, softness: 0.2 });
    assert.deepEqual(resolveShape(settings, 'messages'), { kind: 'polygon', sides: 5, tilt: 10, softness: 0.2 });
    assert.deepEqual(resolveShape(settings, 'buttons'), { kind: 'polygon', sides: 9, tilt: 10, softness: 0.2 });
  });

  it('draws a custom shape with 4 sides as a rectangle unless it is turned by something other than a quarter', () => {
    assert.equal(resolveShape(shapesOf({ kinds: { fields: 'custom' }, sides: 4, tilt: 0 }), 'fields').kind, 'rect');
    assert.equal(resolveShape(shapesOf({ kinds: { fields: 'custom' }, sides: 4, tilt: 90 }), 'fields').kind, 'rect');
    assert.equal(resolveShape(shapesOf({ kinds: { fields: 'custom' }, sides: 4, tilt: 45 }), 'fields').kind, 'polygon');
  });

  it('gives every group its own outline', () => {
    const settings = shapesOf({ kinds: { avatars: 'circle', cards: 'hexagon' } });
    assert.equal(resolveShape(settings, 'avatars').kind, 'ellipse');
    assert.equal(resolveShape(settings, 'cards').kind, 'polygon');
    assert.equal(resolveShape(settings, 'buttons').kind, 'rect');
  });
});

describe('cornerRadius and padding', () => {
  it('makes a circle as round as it can be and a square only as round as the softness says', () => {
    assert.equal(cornerRadius({ kind: 'ellipse', sides: 0, tilt: 0, softness: 1 }, 'messages'), 9999);
    assert.equal(cornerRadius({ kind: 'rect', sides: 4, tilt: 0, softness: 0 }, 'buttons', 48), 0);
    assert.ok(cornerRadius({ kind: 'rect', sides: 4, tilt: 0, softness: 0.5 }, 'buttons', 48) > 0);
  });

  it('turns an avatar fully soft into a circle (half its size), and never more than half a small part', () => {
    assert.equal(cornerRadius({ kind: 'rect', sides: 4, tilt: 0, softness: 1 }, 'avatars', 50), 25);
    assert.equal(cornerRadius({ kind: 'rect', sides: 4, tilt: 0, softness: 1 }, 'avatars', 100), 50);
    assert.ok(cornerRadius({ kind: 'rect', sides: 4, tilt: 0, softness: 1 }, 'badges', 10) <= 5);
    assert.equal(cornerRadius({ kind: 'polygon', sides: 6, tilt: 0, softness: 1 }, 'cards', 40), 0);
  });

  it('adds side padding only to parts that hold text, and only for shapes that cut into it', () => {
    const polygon = { kind: 'polygon', sides: 6, tilt: 0, softness: 0 } as const;
    const ellipse = { kind: 'ellipse', sides: 0, tilt: 0, softness: 1 } as const;
    assert.ok(shapePadding(polygon, 'messages') > 0);
    assert.ok(shapePadding(polygon, 'buttons') > 0);
    assert.ok(shapePadding(polygon, 'fields') > 0);
    assert.ok(shapePadding(ellipse, 'messages') > 0);
    assert.equal(shapePadding(polygon, 'avatars'), 0);
    assert.equal(shapePadding(polygon, 'badges'), 0);
    assert.equal(shapePadding(polygon, 'cards'), 0);
  });
});
