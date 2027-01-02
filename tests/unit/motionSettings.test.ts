import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  DEFAULT_MOTION,
  ENTRANCE_STAGGER_ITEMS,
  ENTRANCE_STAGGER_MS,
  MOTION_STYLES,
  MOTION_STYLE_INFO,
  PLAYED_MOTIONS,
  callScreenAnimation,
  effectiveMotion,
  entranceDelay,
  entranceSpec,
  focusSpec,
  modalAnimation,
  normalizeMotion,
  pressScale,
  screenAnimation,
  tabSceneSpec,
} from '../../src/utils/motionSettings.ts';

// v4.0 animations: the styles, what each does for each kind of movement, and where the app is wired to them.

const NATIVE_STACK_ANIMATIONS = [
  'default',
  'fade',
  'fade_from_bottom',
  'flip',
  'none',
  'simple_push',
  'slide_from_bottom',
  'slide_from_right',
  'slide_from_left',
  'ios_from_right',
  'ios_from_left',
];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}
const sources = walk('src').map((path) => path.split('\\').join('/'));
const phoneSources = sources.filter((path) => /\.tsx?$/.test(path) && !/\.web\.tsx?$/.test(path));
const read = (path: string) => readFileSync(path, 'utf8');
/** Source without comments, so a mention in a comment is not mistaken for code. */
const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const exportsOf = (path: string) =>
  [...read(path).matchAll(/^export (?:async )?(?:function|const|interface|type|class) (\w+)/gm)].map((match) => match[1]).sort();

describe('the styles', () => {
  it('are Standard, Fade, Slide, Slide up, Rise, Push, Zoom and Flip, in that order', () => {
    assert.deepEqual(
      MOTION_STYLE_INFO.map((info) => info.label),
      ['Standard', 'Fade', 'Slide', 'Slide up', 'Rise', 'Push', 'Zoom', 'Flip']
    );
  });

  it('each have a label and a description in the list, in the same order as the ids', () => {
    assert.deepEqual(MOTION_STYLE_INFO.map((info) => info.id), [...MOTION_STYLES]);
    for (const info of MOTION_STYLE_INFO) assert.ok(info.label.length > 0 && info.description.length > 0);
    assert.equal(new Set(MOTION_STYLE_INFO.map((info) => info.label)).size, MOTION_STYLES.length);
  });

  it('offer no way to turn animations off, and read a saved Off from v4.0 as Standard', () => {
    assert.ok(!(MOTION_STYLES as readonly string[]).includes('none'));
    assert.equal(normalizeMotion('none'), 'default');
    assert.deepEqual([...PLAYED_MOTIONS], [...MOTION_STYLES, 'none']);
  });

  it('start as Standard, which is the first style', () => {
    assert.equal(DEFAULT_MOTION, 'default');
    assert.equal(MOTION_STYLES[0], 'default');
  });
});

describe('normalizeMotion', () => {
  it('keeps a saved style', () => {
    for (const style of MOTION_STYLES) assert.equal(normalizeMotion(style), style);
  });

  it('falls back to Standard for anything else (an old or damaged save)', () => {
    for (const bad of [undefined, null, '', 'bounce', 'FADE', 3, {}, ['fade']]) assert.equal(normalizeMotion(bad), 'default');
  });
});

describe('effectiveMotion', () => {
  it("is what was chosen, unless the phone's remove-animations setting is on: then nothing plays, whatever was chosen", () => {
    for (const style of MOTION_STYLES) {
      assert.equal(effectiveMotion(style, false), style);
      assert.equal(effectiveMotion(style, true), 'none');
    }
  });
});

describe('screens', () => {
  it('every style gives a name the phone\'s stack navigator knows', () => {
    for (const style of PLAYED_MOTIONS) {
      assert.ok(NATIVE_STACK_ANIMATIONS.includes(screenAnimation(style)), style);
      assert.ok(NATIVE_STACK_ANIMATIONS.includes(callScreenAnimation(style)), style);
    }
  });

  it('Standard is the phone\'s usual push, and nothing playing is none', () => {
    assert.equal(screenAnimation('default'), 'default');
    assert.equal(screenAnimation('none'), 'none');
  });

  it('the styles are told apart: seven different movements for the eight styles', () => {
    const names = new Set(MOTION_STYLES.map(screenAnimation));
    assert.ok(names.size >= 7, [...names].join(','));
  });

  it('the call screens still rise from the bottom in Standard, and follow any other style', () => {
    assert.equal(callScreenAnimation('default'), 'slide_from_bottom');
    for (const style of PLAYED_MOTIONS.filter((s) => s !== 'default')) assert.equal(callScreenAnimation(style), screenAnimation(style));
  });
});

describe('pop-ups and sheets', () => {
  it('keep their own animation in Standard', () => {
    assert.equal(modalAnimation('default', 'fade'), 'fade');
    assert.equal(modalAnimation('default', 'slide'), 'slide');
  });

  it('are none when nothing plays, and otherwise one of the two the phone has', () => {
    for (const original of ['fade', 'slide'] as const) {
      assert.equal(modalAnimation('none', original), 'none');
      for (const style of MOTION_STYLES.filter((s) => s !== 'default')) {
        assert.ok(['fade', 'slide'].includes(modalAnimation(style, original)), style);
      }
    }
  });

  it('do not depend on the original unless the style is Standard', () => {
    for (const style of PLAYED_MOTIONS.filter((s) => s !== 'default')) {
      assert.equal(modalAnimation(style, 'fade'), modalAnimation(style, 'slide'));
    }
  });
});

describe('things appearing', () => {
  it('nothing playing shows them at once', () => {
    assert.equal(entranceSpec('none'), null);
  });

  it('every style but Fade moves them: a start that differs from the end', () => {
    for (const style of MOTION_STYLES.filter((s) => s !== 'fade')) {
      const spec = entranceSpec(style)!;
      assert.ok(spec.fromX !== 0 || spec.fromY !== 0 || spec.fromScale !== 1 || spec.fromRotateX !== 0, style);
    }
    assert.deepEqual(entranceSpec('fade'), { fromX: 0, fromY: 0, fromScale: 1, fromRotateX: 0 });
  });

  it('Standard rises a little, Slide comes from the side, Slide up from below, Zoom grows, Flip turns', () => {
    assert.ok(entranceSpec('default')!.fromY > 0);
    assert.ok(entranceSpec('slide')!.fromX > 0);
    assert.ok(entranceSpec('slide_up')!.fromY > entranceSpec('default')!.fromY);
    assert.ok(entranceSpec('zoom')!.fromScale < 1);
    assert.ok(entranceSpec('flip')!.fromRotateX > 0);
  });

  it('start close enough that nothing flies across the screen', () => {
    for (const style of MOTION_STYLES) {
      const spec = entranceSpec(style)!;
      assert.ok(Math.abs(spec.fromX) <= 64 && Math.abs(spec.fromY) <= 64, style);
      assert.ok(spec.fromScale >= 0.8 && spec.fromScale <= 1, style);
      assert.ok(spec.fromRotateX >= 0 && spec.fromRotateX < 90, style);
    }
  });

  it('a list appears one item after another, but never makes anyone wait for a long list', () => {
    assert.equal(entranceDelay(0), 0);
    assert.equal(entranceDelay(1), ENTRANCE_STAGGER_MS);
    assert.equal(entranceDelay(3), 3 * ENTRANCE_STAGGER_MS);
    assert.equal(entranceDelay(ENTRANCE_STAGGER_ITEMS), ENTRANCE_STAGGER_ITEMS * ENTRANCE_STAGGER_MS);
    assert.equal(entranceDelay(500), ENTRANCE_STAGGER_ITEMS * ENTRANCE_STAGGER_MS);
    assert.ok(entranceDelay(500) <= 400);
  });

  it('a position that is not a number, or is below zero, has no delay', () => {
    for (const bad of [-1, -50, Number.NaN, Infinity, -Infinity]) assert.equal(entranceDelay(bad), 0);
    assert.equal(entranceDelay(2.9), 2 * ENTRANCE_STAGGER_MS);
  });
});

describe('text boxes and buttons', () => {
  it('nothing playing leaves a tapped text box and a pressed button alone', () => {
    assert.deepEqual(focusSpec('none'), { scale: 1, flash: false });
    assert.equal(pressScale('none'), 1);
  });

  it('Fade lights a tapped text box up instead of growing it, and does not shrink buttons', () => {
    assert.deepEqual(focusSpec('fade'), { scale: 1, flash: true });
    assert.equal(pressScale('fade'), 1);
  });

  it('the other styles grow a tapped text box a little and shrink a pressed button a little', () => {
    for (const style of MOTION_STYLES.filter((s) => s !== 'fade')) {
      const { scale, flash } = focusSpec(style);
      assert.ok(scale > 1 && scale <= 1.05 && !flash, style);
      assert.ok(pressScale(style) < 1 && pressScale(style) >= 0.9, style);
    }
    assert.ok(focusSpec('zoom').scale > focusSpec('default').scale);
    assert.ok(pressScale('zoom') < pressScale('default'));
  });
});

describe('switching tabs', () => {
  it('nothing playing just switches', () => {
    assert.equal(tabSceneSpec('none'), null);
  });

  it('Standard and Fade are the plain fade: no movement at all', () => {
    const plain = { translateX: 0, translateY: 0, scale: 1, rotateY: 0 };
    assert.deepEqual(tabSceneSpec('default'), plain);
    assert.deepEqual(tabSceneSpec('fade'), plain);
  });

  it('every other style adds a movement of its own to the fade', () => {
    assert.ok(tabSceneSpec('slide')!.translateX > tabSceneSpec('push')!.translateX);
    assert.ok(tabSceneSpec('push')!.translateX > 0);
    assert.ok(tabSceneSpec('slide_up')!.translateY > tabSceneSpec('rise')!.translateY);
    assert.ok(tabSceneSpec('rise')!.translateY > 0);
    assert.ok(tabSceneSpec('zoom')!.scale < 1);
    assert.ok(tabSceneSpec('flip')!.rotateY > 0);
  });

  it('never moves a tab far enough, or turns it far enough, to look broken', () => {
    for (const style of MOTION_STYLES) {
      const spec = tabSceneSpec(style)!;
      assert.ok(spec.translateX <= 80 && spec.translateY <= 60, style);
      assert.ok(spec.scale >= 0.85 && spec.scale <= 1, style);
      assert.ok(spec.rotateY >= 0 && spec.rotateY <= 70, style);
    }
  });
});

describe('the browser version', () => {
  it('has a useMotion.web.ts that exports what useMotion.ts exports', () => {
    const phone = exportsOf('src/hooks/useMotion.ts');
    assert.ok(phone.includes('useMotion') && phone.includes('useModalAnimation') && phone.includes('useScreenAnimation'));
    assert.deepEqual(exportsOf('src/hooks/useMotion.web.ts'), phone);
  });

  it('chooses, stores and reads nothing, and keeps every pop-up and screen as it always was', () => {
    const web = code('src/hooks/useMotion.web.ts');
    // Type-only imports are erased from the build, so the store (and the phone modules it loads) is never loaded in a browser.
    assert.match(web, /^import type \{ MotionState \} from '\.\.\/services\/motionStore';$/m);
    assert.doesNotMatch(web.replace(/^import type .*$/gm, ''), /AsyncStorage|motionStore|AccessibilityInfo|useState|useEffect|useSyncExternalStore/);
    assert.match(web, /style: 'none'/);
    assert.match(web, /useModalAnimation\(original: 'fade' \| 'slide'\): ModalAnimation \{\s*return original;/);
    assert.match(web, /useScreenAnimation\(\): StackAnimation \{\s*return 'default';/);
    assert.match(web, /useCallScreenAnimation\(\): StackAnimation \{\s*return 'slide_from_bottom';/);
  });

  it('has no animation section, no motion layout hook and no motion provider in its pages', () => {
    assert.doesNotMatch(read('src/app/(tabs)/me.web.tsx'), /MotionSection|useMotion|motionStore/);
    assert.doesNotMatch(read('src/app/_layout.web.tsx'), /useMotion|motionStore|useScreenAnimation|useCallScreenAnimation/);
    assert.doesNotMatch(read('src/app/(tabs)/_layout.web.tsx'), /useMotion|useTabMotion|motionStore/);
  });

  it('leaves out of the browser check exactly the phone file that its web file replaces', () => {
    const config = JSON.parse(read('tsconfig.web.json')) as { exclude?: string[] };
    assert.ok(config.exclude?.includes('src/hooks/useMotion.ts'));
    assert.ok(existsSync('src/hooks/useMotion.web.ts'));
  });
});

describe('the stored choice', () => {
  const store = code('src/services/motionStore.ts');

  it('is kept on this phone under syph.motion, and never overwrites a change made while it loads', () => {
    assert.match(store, /STORAGE_KEY = 'syph\.motion'/);
    assert.match(store, /AsyncStorage\.setItem\(STORAGE_KEY, chosen\)/);
    assert.match(store, /if \(touched \|\| !saved\) return;/);
  });

  it('reads an unknown saved value as Standard', () => {
    assert.match(store, /normalizeMotion\(saved\)/);
    assert.match(store, /normalizeMotion\(style\)/);
  });

  it("follows the phone's remove-animations setting, now and when it changes", () => {
    assert.match(store, /AccessibilityInfo\.isReduceMotionEnabled\(\)/);
    assert.match(store, /addEventListener\('reduceMotionChanged', setReduced\)/);
    assert.match(store, /effectiveMotion\(chosen, reduced\)/);
  });

  it('is not synced to the profile: how things move belongs to the phone in the hand', () => {
    assert.doesNotMatch(store, /userService|patchCachedProfile|useAuth|firestore/i);
  });
});

describe('wiring: screens', () => {
  it('the root stack uses the chosen screen animation, and keeps animations off until the splash is gone', () => {
    const stack = code('src/components/StartupStack.tsx');
    assert.match(stack, /const screenAnimation = useScreenAnimation\(\)/);
    assert.match(stack, /animation: splashHidden \? screenAnimation : 'none'/);
  });

  it('opening a chat and opening a profile ride that stack (no animation of their own that would override it)', () => {
    const layout = code('src/app/_layout.tsx');
    for (const name of ['chat/\\[id\\]', 'contact/\\[uid\\]']) {
      const screen = layout.match(new RegExp(`<Stack\\.Screen name="${name}"[^>]*>`));
      assert.ok(screen, name);
      assert.doesNotMatch(screen![0], /animation/);
    }
  });

  it('both call screens follow the call animation', () => {
    const layout = code('src/app/_layout.tsx');
    assert.match(layout, /const callAnimation = useCallScreenAnimation\(\)/);
    assert.equal((layout.match(/animation: callAnimation/g) ?? []).length, 2);
    assert.doesNotMatch(layout, /animation: 'slide_from_bottom'/);
  });
});

describe('wiring: pop-ups', () => {
  const withModal = phoneSources.filter((path) => /<Modal\b/.test(code(path)));

  it('no pop-up of the phone has a fixed animation: they all follow the chosen style', () => {
    assert.ok(withModal.length >= 12, `${withModal.length} files with a Modal`);
    for (const path of withModal) assert.doesNotMatch(code(path), /animationType="/, path);
  });

  it('each one asks for its usual animation as the original, so Standard keeps it', () => {
    const originals: Record<string, string> = {
      'src/components/parchment/DialogHost.tsx': 'fade',
      'src/components/chat/MessageActionSheet.tsx': 'fade',
      'src/components/chat/VideoPlayerModal.tsx': 'fade',
      'src/components/chat/ForwardPicker.tsx': 'slide',
      'src/components/chat/GroupInfoModal.tsx': 'slide',
      'src/components/chat/LocationShareSheet.tsx': 'slide',
      'src/components/chat/GifPicker.tsx': 'slide',
      'src/components/chat/LocationViewer.tsx': 'slide',
      'src/components/chat/ReadBySheet.tsx': 'slide',
      'src/components/call/AddPeopleSheet.tsx': 'slide',
      'src/hooks/useIncomingCalls.tsx': 'fade',
      'src/app/(tabs)/add.tsx': 'slide',
    };
    for (const [path, original] of Object.entries(originals)) {
      const source = code(path);
      assert.match(source, new RegExp(`const modalAnimation = useModalAnimation\\('${original}'\\)`), path);
      assert.match(source, /animationType=\{modalAnimation\}/, path);
    }
  });
});

describe('wiring: text boxes', () => {
  const withInput = phoneSources.filter((path) => /<MotionInput\b/.test(code(path)));

  it('the boxes around the phone text boxes move when the text box is tapped', () => {
    for (const path of [
      'src/components/chat/MessageInput.tsx',
      'src/app/(tabs)/add.tsx',
      'src/app/(tabs)/index.tsx',
      'src/app/(tabs)/me.tsx',
      'src/app/(auth)/login.tsx',
      'src/app/(auth)/register.tsx',
      'src/components/profile/NameSection.tsx',
      'src/components/profile/AccountEmailSection.tsx',
      'src/components/chat/GifPicker.tsx',
      'src/components/chat/GroupInfoModal.tsx',
      'src/components/call/AddPeopleSheet.tsx',
      'src/app/chat/[id].tsx',
    ]) {
      assert.ok(withInput.includes(path), `${path} has no MotionInput`);
    }
  });

  it('every MotionInput sits in a Shaped box that has the focus prop, and the plain TextInput is gone from those files', () => {
    for (const path of withInput) {
      if (path === 'src/components/MotionInput.tsx') continue;
      const source = code(path);
      const inputs = (source.match(/<MotionInput\b/g) ?? []).length;
      const boxes = (source.match(/<Shaped\b[^>]*?\bfocus\b/g) ?? []).length;
      assert.ok(boxes >= 1 && boxes <= inputs, `${path}: ${inputs} inputs, ${boxes} focus boxes`);
      assert.doesNotMatch(source, /<TextInput\b/, path);
    }
  });

  it('the browser Shaped ignores the focus prop', () => {
    assert.match(read('src/components/shapes/Shaped.web.tsx'), /focus\?: boolean/);
    assert.match(read('src/components/shapes/Shaped.web.tsx'), /focus: _focus/);
  });
});

describe('wiring: appearing and pressing', () => {
  it('search results of the Add tab, the chats, the profile and the newest message move in', () => {
    assert.match(code('src/app/(tabs)/add.tsx'), /<Entrance index=\{index\} seenKey=\{`user:\$\{searchTerm\}:\$\{item\.uid\}`\}>/);
    assert.match(code('src/app/(tabs)/index.tsx'), /<Entrance index=\{index\} seenKey=\{`chat:\$\{item\.id\}`\}>/);
    const contact = code('src/app/contact/[uid].tsx');
    assert.equal((contact.match(/<Entrance\b/g) ?? []).length, 3);
    assert.match(contact, /seenKey=\{`\$\{visit\}:call:\$\{item\.id\}`\}/);
    const chat = code('src/app/chat/[id].tsx');
    assert.match(chat, /<Entrance seenKey=\{entranceKey\}>/);
    assert.match(chat, /if \(index !== 0\) markEntered\(\[entranceKey\]\)/);
    assert.match(chat, /markEntered\(\[`msg:\$\{messages\[0\]\.id\}`\]\)/);
  });

  it('Entrance runs on the native thread, plays once, and shows Off at once', () => {
    const entrance = code('src/components/Entrance.tsx');
    assert.match(entrance, /useNativeDriver: Platform\.OS !== 'web'/);
    assert.match(entrance, /useEffect\(\(\) => \{[\s\S]*?\}, \[\]\)/);
    assert.match(entrance, /new Animated\.Value\(played \? 0 : 1\)/);
    assert.match(entrance, /entered\.has\(seenKey\)/);
  });

  it('a pressed button gets a little smaller, from the style that plays', () => {
    const shaped = code('src/components/shapes/Shaped.tsx');
    assert.match(shaped, /const squeeze = pressScale\(useMotionStyle\(\)\)/);
    assert.match(shaped, /pressedStyle\(shapedStyle\(resolve\(pressed\), shape, group\), pressed, squeeze\)/);
  });
});

describe('the Animations section of the Me tab', () => {
  const section = code('src/components/profile/MotionSection.tsx');

  it('is in the Me tab, after the outlines', () => {
    const me = code('src/app/(tabs)/me.tsx');
    assert.match(me, /<MotionSection \/>/);
    assert.ok(me.indexOf('<EdgesSection />') < me.indexOf('<MotionSection />'));
  });

  it('lists every style from the one list, with no Off, and saves the pick', () => {
    assert.doesNotMatch(section, /\bOff\b/);
    assert.match(section, /MOTION_STYLE_INFO\.map/);
    assert.match(section, /setStyle\(id\)/);
    assert.match(section, /const \{ chosen, reduced, setStyle \} = useMotion\(\)/);
  });

  it("says so when the phone's own setting removes animations", () => {
    assert.match(section, /"remove animations" setting is on/);
  });

  it('has a preview that replays, a text box and a button to try', () => {
    assert.match(section, /<Entrance key=\{`\$\{chosen\}:\$\{plays\}`\}>/);
    assert.match(section, /<MotionInput/);
    assert.match(section, /Press to try the button/);
  });
});
