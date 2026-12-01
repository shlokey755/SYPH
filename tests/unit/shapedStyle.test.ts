import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { outlineOf } from '../../src/utils/shapeGeometry.ts';
import { POLYGON_CORNER, resolveShape, shapedStyle, shapesOf } from '../../src/utils/shapeSettings.ts';

const plain = shapesOf({});
const hexagons = shapesOf({ kinds: { avatars: 'hexagon', messages: 'hexagon', buttons: 'hexagon', cards: 'hexagon' } });
const circles = shapesOf({ kinds: { avatars: 'circle', messages: 'circle', buttons: 'circle' } });
const soft = shapesOf({ softness: 100 });

describe('shapedStyle', () => {
  it('leaves a part alone with the plain look, apart from a zero corner radius', () => {
    const style = { width: 40, height: 40, backgroundColor: '#0AF', borderWidth: 1, borderColor: '#fff', paddingHorizontal: 12 };
    assert.deepEqual(shapedStyle(style, resolveShape(plain, 'avatars'), 'avatars'), { ...style, borderRadius: 0 });
  });

  it('rounds a square avatar into a circle at full softness, using its own size', () => {
    const style = shapedStyle({ width: 50, height: 50 }, resolveShape(soft, 'avatars'), 'avatars');
    assert.equal(style.borderRadius, 25);
  });

  it('makes a circle part as round as it can be, and adds side padding to ones that hold text', () => {
    const bubble = shapedStyle({ paddingHorizontal: 12, paddingVertical: 8 }, resolveShape(circles, 'messages'), 'messages');
    assert.equal(bubble.borderRadius, 9999);
    assert.equal(bubble.paddingLeft, 18);
    assert.equal(bubble.paddingRight, 18);
    assert.equal(bubble.paddingVertical, 8);
    const avatar = shapedStyle({ width: 40, height: 40 }, resolveShape(circles, 'avatars'), 'avatars');
    assert.equal(avatar.paddingLeft, undefined);
  });

  it('empties the fill and border colour of a polygon but keeps its size, padding and border width', () => {
    const style = { width: 50, height: 50, backgroundColor: '#0AF', borderWidth: 2, borderColor: '#fff', padding: 4 };
    const result = shapedStyle(style, resolveShape(hexagons, 'avatars'), 'avatars');
    assert.equal(result.backgroundColor, 'transparent');
    assert.equal(result.borderColor, 'transparent');
    assert.equal(result.borderWidth, 2);
    assert.equal(result.width, 50);
    assert.equal(result.padding, 4);
    assert.equal(result.paddingLeft, undefined, 'avatars hold no text');
  });

  it('adds the extra padding to the side padding the part already has, in either way of writing it', () => {
    const shape = resolveShape(hexagons, 'buttons');
    assert.equal(shapedStyle({ paddingHorizontal: 10 }, shape, 'buttons').paddingLeft, 18);
    assert.equal(shapedStyle({ padding: 10 }, shape, 'buttons').paddingRight, 18);
    const both = shapedStyle({ paddingHorizontal: 10, paddingLeft: 20 }, shape, 'buttons');
    assert.equal(both.paddingLeft, 28);
    assert.equal(both.paddingRight, 18);
    assert.equal(shapedStyle({}, shape, 'buttons').paddingLeft, 8);
  });

  it('does not change the style that was passed in', () => {
    const style = { width: 40, height: 40, backgroundColor: '#0AF' };
    shapedStyle(style, resolveShape(hexagons, 'avatars'), 'avatars');
    assert.deepEqual(style, { width: 40, height: 40, backgroundColor: '#0AF' });
  });
});

describe('outlineOf', () => {
  const size = { width: 60, height: 60 };

  it('is null for anything but a polygon with a size', () => {
    assert.equal(outlineOf({}, resolveShape(plain, 'avatars'), POLYGON_CORNER.avatars, size), null);
    assert.equal(outlineOf({}, resolveShape(circles, 'avatars'), POLYGON_CORNER.avatars, size), null);
    assert.equal(outlineOf({}, resolveShape(hexagons, 'avatars'), POLYGON_CORNER.avatars, null), null);
    assert.equal(outlineOf({}, resolveShape(hexagons, 'avatars'), POLYGON_CORNER.avatars, { width: 0, height: 0 }), null);
  });

  it('draws the fill and border of the part as a closed path', () => {
    const outline = outlineOf({ backgroundColor: '#0AF', borderColor: '#fff', borderWidth: 2 }, resolveShape(hexagons, 'avatars'), POLYGON_CORNER.avatars, size);
    assert.ok(outline);
    assert.ok(outline.path.startsWith('M') && outline.path.endsWith('Z'));
    assert.equal(outline.fill, '#0AF');
    assert.equal(outline.stroke, '#fff');
    assert.equal(outline.strokeWidth, 2);
  });

  it('has no fill for a hollow part and no stroke without a border', () => {
    const hollow = outlineOf({ backgroundColor: 'transparent', borderColor: '#0AF', borderWidth: 2 }, resolveShape(hexagons, 'messages'), POLYGON_CORNER.messages, { width: 200, height: 40 });
    assert.equal(hollow?.fill, 'none');
    assert.equal(hollow?.stroke, '#0AF');
    const borderless = outlineOf({ backgroundColor: '#0AF', borderColor: '#fff' }, resolveShape(hexagons, 'messages'), POLYGON_CORNER.messages, { width: 200, height: 40 });
    assert.equal(borderless?.stroke, 'none');
    assert.equal(borderless?.strokeWidth, 0);
  });
});
