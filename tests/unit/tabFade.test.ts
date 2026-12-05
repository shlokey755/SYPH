import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { TAB_FADE_MS, tabFadeOpacity, tabFadeStops } from '../../src/utils/tabFade.ts';

describe('tab fade curve', () => {
  it('shows the tab that is on screen fully and one that is completely away not at all', () => {
    assert.equal(tabFadeOpacity(0), 1);
    assert.equal(tabFadeOpacity(1), 0);
    assert.equal(tabFadeOpacity(-1), 0);
  });

  it('is the same for a tab to the left and a tab to the right', () => {
    for (const distance of [0.1, 0.25, 0.5, 0.9]) assert.equal(tabFadeOpacity(-distance), tabFadeOpacity(distance));
  });

  it('only ever gets fainter the further away a tab is, and stays between 0 and 1', () => {
    let last = 2;
    for (let step = 0; step <= 100; step += 1) {
      const opacity = tabFadeOpacity(step / 100);
      assert.ok(opacity >= 0 && opacity <= 1);
      assert.ok(opacity < last);
      last = opacity;
    }
  });

  it('never lets the background shine through while the old and the new tab swap', () => {
    // The navigator moves the old tab from 0 to 1 and the new one from 1 to 0 over the same eased curve. The new tab is drawn
    // on top, so what shows through is what neither of them covers.
    for (let step = 0; step <= 100; step += 1) {
      const progress = step / 100;
      const outgoing = tabFadeOpacity(progress);
      const incoming = tabFadeOpacity(1 - progress);
      const covered = 1 - (1 - outgoing) * (1 - incoming);
      assert.ok(covered >= 0.93, `${covered} at ${progress}`);
    }
    // A plain cross-fade (1 - distance) would leave a quarter of the background showing in the middle.
    const plain = 1 - (1 - 0.5) * (1 - 0.5);
    assert.equal(plain, 0.75);
  });

  it('ignores a distance that is not a number, and anything beyond a full step away', () => {
    assert.equal(tabFadeOpacity(Number.NaN), 0);
    assert.equal(tabFadeOpacity(Infinity), 0);
    assert.equal(tabFadeOpacity(3), 0);
    assert.equal(tabFadeOpacity(-3), 0);
  });
});

describe('tab fade stops', () => {
  const { inputRange, outputRange } = tabFadeStops();

  it('run from -1 to 1 in rising order, with one opacity each', () => {
    assert.equal(inputRange[0], -1);
    assert.equal(inputRange[inputRange.length - 1], 1);
    assert.equal(inputRange.length, outputRange.length);
    for (let index = 1; index < inputRange.length; index += 1) assert.ok(inputRange[index] > inputRange[index - 1]);
  });

  it('include the shown tab (0) at full opacity and both ends at none', () => {
    assert.equal(outputRange[inputRange.indexOf(0)], 1);
    assert.equal(outputRange[0], 0);
    assert.equal(outputRange[outputRange.length - 1], 0);
  });

  it('follow the curve at every stop', () => {
    inputRange.forEach((distance, index) => assert.equal(outputRange[index], tabFadeOpacity(distance)));
  });
});

describe('tab fade timing', () => {
  it('is quick enough for a swipe and slow enough to read as a fade', () => {
    assert.ok(TAB_FADE_MS >= 200 && TAB_FADE_MS <= 400);
  });
});

describe('wiring', () => {
  it('the tab layout takes its transition from useTabMotion, ahead of its own options', () => {
    const layout = readFileSync('src/app/(tabs)/_layout.tsx', 'utf8');
    assert.match(layout, /import \{ useTabMotion \} from '\.\.\/\.\.\/hooks\/useTabMotion'/);
    assert.match(layout, /const motion = useTabMotion\(\)/);
    assert.match(layout, /screenOptions=\{\{\s*\.\.\.motion,/);
  });

  it('eases in and out over TAB_FADE_MS, fades the whole scene, and is instant for Off (which the phone setting forces)', () => {
    const hook = readFileSync('src/hooks/useTabMotion.ts', 'utf8');
    assert.match(hook, /duration: TAB_FADE_MS/);
    assert.match(hook, /Easing\.inOut\(Easing\.ease\)/);
    assert.match(hook, /sceneStyleInterpolator: sceneOf\(spec\)/);
    assert.match(hook, /tabFadeStops\(\)/);
    assert.match(hook, /animation: 'none'/);
    // The phone's "remove animations" setting reaches the tabs as the Off style (services/motionStore.ts), not by a check of its own.
    assert.match(hook, /useMotionStyle\(\)/);
  });

  it('the browser layout is not touched: it has no fade and no tab hook', () => {
    assert.doesNotMatch(readFileSync('src/app/(tabs)/_layout.web.tsx', 'utf8'), /useTabFade|useTabMotion|tabFade/);
  });
});
