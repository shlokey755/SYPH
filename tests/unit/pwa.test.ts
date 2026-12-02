import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appFileUrls,
  canUseWorker,
  createInstallOffer,
  installKind,
  isIos,
  isStandalone,
  readInstallEnv,
  registerWorker,
  startPwa,
  WORKER_FILE,
  type PwaWindow,
} from '../../src/services/pwa.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const MAC = IPAD_AS_MAC;

describe('what to offer in the Me tab', () => {
  it('knows an iPhone, an iPod and an iPad, and an iPad that says it is a Mac', () => {
    assert.equal(isIos({ userAgent: IPHONE }), true);
    assert.equal(isIos({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)' }), true);
    assert.equal(isIos({ userAgent: IPAD_AS_MAC, platform: 'MacIntel', maxTouchPoints: 5 }), true);
  });

  it('does not take an Android phone, a Mac or a Windows computer for one', () => {
    assert.equal(isIos({ userAgent: ANDROID, platform: 'Linux armv8l', maxTouchPoints: 5 }), false);
    assert.equal(isIos({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }), false);
    assert.equal(isIos({ userAgent: MAC, platform: 'MacIntel' }), false);
    assert.equal(isIos({ userAgent: '' }), false);
  });

  it('knows an app opened from the Home Screen, or the app list, from a tab', () => {
    assert.equal(isStandalone({ userAgent: IPHONE, navigatorStandalone: true }), true);
    assert.equal(isStandalone({ userAgent: ANDROID, displayStandalone: true }), true);
    assert.equal(isStandalone({ userAgent: IPHONE, navigatorStandalone: false, displayStandalone: false }), false);
    assert.equal(isStandalone({ userAgent: IPHONE }), false);
  });

  it('offers nothing once installed, the browser\'s window when it gave one, the Share steps on iOS, and nothing elsewhere', () => {
    assert.equal(installKind({ userAgent: IPHONE, navigatorStandalone: true }), 'installed');
    assert.equal(installKind({ userAgent: ANDROID, displayStandalone: true, canPrompt: true }), 'installed');
    assert.equal(installKind({ userAgent: ANDROID, canPrompt: true }), 'prompt');
    assert.equal(installKind({ userAgent: IPHONE }), 'ios');
    assert.equal(installKind({ userAgent: IPHONE, navigatorStandalone: false }), 'ios');
    assert.equal(installKind({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }), 'none');
    assert.equal(installKind({ userAgent: '' }), 'none');
  });

  it('reads what the browser says about itself, and nothing where there is no browser', () => {
    const env = readInstallEnv(
      {
        navigator: { userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5, standalone: true },
        matchMedia: (query) => ({ matches: query === '(display-mode: standalone)' }),
      },
      { ready: () => true }
    );
    assert.deepEqual(env, {
      userAgent: IPHONE,
      platform: 'iPhone',
      maxTouchPoints: 5,
      navigatorStandalone: true,
      displayStandalone: true,
      canPrompt: true,
    });
    const empty = readInstallEnv(undefined, { ready: () => false });
    assert.equal(installKind(empty), 'none');
    const broken = readInstallEnv(
      {
        navigator: { userAgent: ANDROID },
        matchMedia: () => {
          throw new Error('no');
        },
      },
      { ready: () => false }
    );
    assert.equal(broken.displayStandalone, false);
  });
});

describe('the browser\'s offer to install', () => {
  function offerWith() {
    const handlers = new Map<string, (event: Event) => void>();
    const offer = createInstallOffer();
    offer.watch({ addEventListener: (type, listener) => void handlers.set(type, listener) });
    const send = (type: string, event: object = {}) => handlers.get(type)?.(event as Event);
    return { offer, send };
  }

  function offered(outcome: string | Error) {
    const log: string[] = [];
    const event = {
      preventDefault: () => void log.push('prevented'),
      prompt: async () => void log.push('prompted'),
      userChoice: outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve({ outcome }),
    };
    return { event, log };
  }

  it('keeps the offer, so the Me tab can use it later, and holds back the browser\'s own bar', () => {
    const { offer, send } = offerWith();
    assert.equal(offer.ready(), false);
    const { event, log } = offered('accepted');
    send('beforeinstallprompt', event);
    assert.equal(offer.ready(), true);
    assert.deepEqual(log, ['prevented']);
  });

  it('shows the window and says what the person chose, once', async () => {
    const { offer, send } = offerWith();
    assert.equal(await offer.prompt(), 'unavailable');
    const accepted = offered('accepted');
    send('beforeinstallprompt', accepted.event);
    assert.equal(await offer.prompt(), 'accepted');
    assert.deepEqual(accepted.log, ['prevented', 'prompted']);
    assert.equal(offer.ready(), false);
    assert.equal(await offer.prompt(), 'unavailable');

    send('beforeinstallprompt', offered('dismissed').event);
    assert.equal(await offer.prompt(), 'dismissed');
  });

  it('calls a window that failed to open a dismissed one', async () => {
    const { offer, send } = offerWith();
    send('beforeinstallprompt', offered(new Error('closed')).event);
    assert.equal(await offer.prompt(), 'dismissed');
  });

  it('lets go of the offer once the app is installed, and tells whoever is looking', () => {
    const { offer, send } = offerWith();
    let told = 0;
    const stop = offer.subscribe(() => told++);
    send('beforeinstallprompt', offered('accepted').event);
    assert.equal(told, 1);
    send('appinstalled');
    assert.equal(offer.ready(), false);
    assert.equal(told, 2);
    stop();
    send('beforeinstallprompt', offered('accepted').event);
    assert.equal(told, 2, 'nobody is told after they stop looking');
  });
});

describe('appFileUrls', () => {
  const origin = 'https://syph.web.app';

  it('keeps the app\'s own files, once each, and nothing else', () => {
    const urls = appFileUrls(
      [
        'https://syph.web.app/_expo/static/js/web/entry-0123456789abcdef.js',
        'https://syph.web.app/_expo/static/js/web/entry-0123456789abcdef.js',
        'https://syph.web.app/assets/fonts/PirataOne.0123456789abcdef.ttf?x=1',
        'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen',
        'https://syph.web.app/icons/icon-192.png',
        'https://syph.web.app/',
        'https://other.web.app/assets/a.png',
        'not a url at all',
      ],
      origin
    );
    assert.deepEqual(urls, [
      'https://syph.web.app/_expo/static/js/web/entry-0123456789abcdef.js',
      'https://syph.web.app/assets/fonts/PirataOne.0123456789abcdef.ttf?x=1',
    ]);
  });

  it('stops at the limit', () => {
    const names = Array.from({ length: 10 }, (_, i) => `${origin}/assets/f${i}.0123456789abcdef.png`);
    assert.equal(appFileUrls(names, origin, 4).length, 4);
  });
});

describe('canUseWorker', () => {
  it('wants https, or this computer\'s own address', () => {
    assert.equal(canUseWorker({ protocol: 'https:', hostname: 'syph.web.app' }), true);
    assert.equal(canUseWorker({ protocol: 'http:', hostname: 'localhost' }), true);
    assert.equal(canUseWorker({ protocol: 'http:', hostname: '127.0.0.1' }), true);
    assert.equal(canUseWorker({ protocol: 'http:', hostname: 'syph.example.com' }), false);
    assert.equal(canUseWorker({ protocol: 'http:', hostname: '192.168.1.20' }), false);
  });
});

/** A browser with a service worker container that records what it is asked to do. */
function browser(options: { protocol?: string; hostname?: string; readyState?: string; failRegister?: boolean; noWorker?: boolean } = {}) {
  const log: string[] = [];
  const posted: unknown[] = [];
  const registrations: { file: string; options: unknown }[] = [];
  const windowListeners = new Map<string, () => void>();
  const documentListeners = new Map<string, () => void>();
  let updates = 0;
  const document = { readyState: options.readyState ?? 'complete', visibilityState: 'hidden', addEventListener: (type: string, listener: () => void) => void documentListeners.set(type, listener) };
  const registration = {
    active: { postMessage: (message: unknown) => void posted.push(message) },
    update: async () => void updates++,
  };
  const win: PwaWindow = {
    location: { protocol: options.protocol ?? 'https:', hostname: options.hostname ?? 'syph.web.app', origin: `${options.protocol ?? 'https:'}//${options.hostname ?? 'syph.web.app'}` },
    navigator: options.noWorker
      ? {}
      : {
          serviceWorker: {
            register: async (file, registerOptions) => {
              registrations.push({ file, options: registerOptions });
              if (options.failRegister) throw new Error('refused');
              return registration;
            },
            ready: Promise.resolve(registration),
          },
        },
    document,
    addEventListener: (type, listener) => void windowListeners.set(type, listener as () => void),
    performance: {
      getEntriesByType: () => [
        { name: 'https://syph.web.app/_expo/static/js/web/entry-0123456789abcdef.js' },
        { name: 'https://firestore.googleapis.com/x' },
      ],
    },
  };
  return { win, log, posted, registrations, windowListeners, documentListeners, document, updates: () => updates };
}

async function quietly<T>(run: () => Promise<T>): Promise<{ result: T; warnings: unknown[][] }> {
  const warnings: unknown[][] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args);
  try {
    return { result: await run(), warnings };
  } finally {
    console.warn = original;
  }
}

describe('registerWorker', () => {
  it('registers /sw.js for the whole site and hands it the files the page has loaded', async () => {
    const b = browser();
    const registration = await registerWorker(b.win);
    assert.ok(registration);
    assert.deepEqual(b.registrations, [{ file: WORKER_FILE, options: { scope: '/', updateViaCache: 'none' } }]);
    assert.deepEqual(b.posted, [{ type: 'keep-files', urls: ['https://syph.web.app/_expo/static/js/web/entry-0123456789abcdef.js'] }]);
  });

  it('waits for the page to finish loading, so that it does not compete with the app', async () => {
    const b = browser({ readyState: 'loading' });
    const done = registerWorker(b.win);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(b.registrations.length, 0);
    b.windowListeners.get('load')?.();
    await done;
    assert.equal(b.registrations.length, 1);
  });

  it('looks for a newer version each time the app comes back to the front, and not while it is hidden', async () => {
    const b = browser();
    await registerWorker(b.win);
    b.documentListeners.get('visibilitychange')?.();
    assert.equal(b.updates(), 0);
    b.document.visibilityState = 'visible';
    b.documentListeners.get('visibilitychange')?.();
    assert.equal(b.updates(), 1);
  });

  it('does nothing, quietly, where a worker cannot run', async () => {
    for (const options of [{ noWorker: true }, { protocol: 'http:', hostname: 'syph.example.com' }]) {
      const b = browser(options);
      const { result, warnings } = await quietly(() => registerWorker(b.win));
      assert.equal(result, null);
      assert.equal(b.registrations.length, 0);
      assert.equal(warnings.length, 0);
    }
  });

  it('says once, and does not throw, when the browser refuses the worker', async () => {
    const b = browser({ failRegister: true });
    const { result, warnings } = await quietly(() => registerWorker(b.win));
    assert.equal(result, null);
    assert.equal(warnings.length, 1);
    assert.match(String(warnings[0][0]), /offline copy/);
  });
});

describe('startPwa', () => {
  function offerSpy() {
    const watched: unknown[] = [];
    return { watched, offer: { watch: (win: unknown) => void watched.push(win) } as Parameters<typeof startPwa>[2] };
  }

  it('always keeps the browser\'s offer, and starts the worker only in a production build', async () => {
    const dev = browser();
    const devSpy = offerSpy();
    startPwa(dev.win, { production: false }, devSpy.offer);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(devSpy.watched.length, 1);
    assert.equal(dev.registrations.length, 0, 'a development server\'s files keep their names, so they must never be kept');

    const live = browser();
    const liveSpy = offerSpy();
    startPwa(live.win, { production: true }, liveSpy.offer);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(liveSpy.watched.length, 1);
    assert.equal(live.registrations.length, 1);
  });
});
