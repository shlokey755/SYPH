import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

// public/sw.js run as the browser runs it (a script with `self`, `caches` and `fetch`), with the cache and the network replaced by
// ones that can be looked into and made to fail. Run from the repository root, like the other tests.
const SOURCE = readFileSync('public/sw.js', 'utf8');
const ORIGIN = 'https://syph.test';
const PAGES = 'syph-pages-v1';
const FILES = 'syph-files-v1';
const HTML = (body = '') =>
  `<!doctype html><html><head><link rel="stylesheet" href="/_expo/static/css/web-aaaaaaaaaaaaaaaa.css"><link rel="manifest" href="/manifest.webmanifest"></head>` +
  `<body><div id="root"></div>${body}<script src="/_expo/static/js/web/entry-bbbbbbbbbbbbbbbb.js" defer></script></body></html>`;

const keyOf = (input: string | { url: string }) => (typeof input === 'string' ? new URL(input, ORIGIN).href : input.url);

class FakeCache {
  entries = new Map<string, Response>();
  async match(request: string | { url: string }) {
    return this.entries.get(keyOf(request))?.clone();
  }
  async put(request: string | { url: string }, response: Response) {
    this.entries.delete(keyOf(request));
    this.entries.set(keyOf(request), response);
  }
  async keys() {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
  async delete(request: string | { url: string }) {
    return this.entries.delete(keyOf(request));
  }
}

type Respond = (url: string) => Response | Promise<Response>;
const ok = (text: string, status = 200) => new Response(text, { status });
const offline: Respond = () => {
  throw new TypeError('Failed to fetch');
};

function boot(respond: Respond = (url) => ok(`body of ${url}`)) {
  const stores = new Map<string, FakeCache>();
  const handlers = new Map<string, (event: unknown) => void>();
  const fetched: string[] = [];
  const state = { skipped: false, claimed: false, respond };
  const caches = {
    open: async (name: string) => stores.get(name) ?? stores.set(name, new FakeCache()).get(name)!,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: unknown) => void) => void handlers.set(type, listener),
    skipWaiting: async () => void (state.skipped = true),
    clients: { claim: async () => void (state.claimed = true) },
  };
  const context = vm.createContext({
    self,
    caches,
    Response,
    URL,
    // The worker waits four seconds for a slow page; the test waits twenty milliseconds.
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms >= 1000 ? 20 : ms),
    fetch: async (input: string | { url: string }) => {
      const url = keyOf(input);
      fetched.push(url.replace(ORIGIN, ''));
      return state.respond(url);
    },
  });
  vm.runInContext(SOURCE, context);

  const waitFor = (events: Promise<unknown>[]) => Promise.all(events).then(() => undefined);
  const lifecycle = async (type: 'install' | 'activate') => {
    const pending: Promise<unknown>[] = [];
    handlers.get(type)!({ waitUntil: (promise: Promise<unknown>) => void pending.push(Promise.resolve(promise)) });
    await waitFor(pending);
  };
  const ask = (init: Record<string, unknown>) => {
    let answer: Promise<Response> | null = null;
    const pending: Promise<unknown>[] = [];
    handlers.get('fetch')!({
      request: { method: 'GET', mode: 'no-cors', cache: 'default', headers: new Headers(), ...init, url: ORIGIN + init.path },
      respondWith: (promise: Promise<Response>) => void (answer = Promise.resolve(promise)),
      waitUntil: (promise: Promise<unknown>) => void pending.push(Promise.resolve(promise)),
    });
    return { handled: answer !== null, response: answer as Promise<Response> | null, settle: () => waitFor(pending) };
  };
  const page = (path: string) => ask({ path, mode: 'navigate' });
  const file = (path: string, init: Record<string, unknown> = {}) => ask({ path, ...init });
  const message = async (data: unknown) => {
    const pending: Promise<unknown>[] = [];
    handlers.get('message')!({ data, waitUntil: (promise: Promise<unknown>) => void pending.push(Promise.resolve(promise)) });
    await waitFor(pending);
  };
  const stored = (name: string) => [...(stores.get(name)?.entries.keys() ?? [])].map((url) => url.replace(ORIGIN, ''));
  const kept = async (name: string, path: string) => (await stores.get(name)?.match(path))?.text();
  return { state, handlers, fetched, stores, caches, lifecycle, page, file, message, stored, kept };
}

const sorted = (values: string[]) => [...values].sort();

describe('the service worker: starting', () => {
  it('keeps the start page and the files it names, and takes over at once', async () => {
    const sw = boot((url) => (url === `${ORIGIN}/` ? ok(HTML()) : ok(`body of ${url}`)));
    await sw.lifecycle('install');
    assert.deepEqual(sw.stored(PAGES), ['/']);
    assert.deepEqual(sorted(sw.stored(FILES)), [
      '/_expo/static/css/web-aaaaaaaaaaaaaaaa.css',
      '/_expo/static/js/web/entry-bbbbbbbbbbbbbbbb.js',
      '/icons/apple-touch-icon.png',
      '/icons/icon-192.png',
      '/manifest.webmanifest',
    ]);
    assert.equal(sw.state.skipped, true);
    await sw.lifecycle('activate');
    assert.equal(sw.state.claimed, true);
  });

  it('does not install when the start page cannot be had, so a half-copy is never used', async () => {
    const sw = boot(() => ok('down', 503));
    await assert.rejects(sw.lifecycle('install'), /start page answered 503/);
    assert.equal(sw.state.skipped, false);
    assert.deepEqual(sw.stored(PAGES), []);
    const offlineAtStart = boot(offline);
    await assert.rejects(offlineAtStart.lifecycle('install'));
  });

  it('carries on installing when one of the files will not come', async () => {
    const sw = boot((url) => {
      if (url === `${ORIGIN}/`) return ok(HTML());
      if (url.endsWith('.js')) return ok('gone', 404);
      return ok(`body of ${url}`);
    });
    await sw.lifecycle('install');
    assert.equal(sw.state.skipped, true);
    assert.ok(sw.stored(FILES).includes('/_expo/static/css/web-aaaaaaaaaaaaaaaa.css'));
    assert.ok(!sw.stored(FILES).includes('/_expo/static/js/web/entry-bbbbbbbbbbbbbbbb.js'), 'a missing file is not kept');
  });

  it('clears the copies of an older version and of nobody else', async () => {
    const sw = boot();
    for (const name of ['syph-pages-v0', 'syph-files-v0', PAGES, FILES, 'workbox-precache', 'someone-else']) await sw.caches.open(name);
    await sw.lifecycle('activate');
    assert.deepEqual(sorted(await sw.caches.keys()), sorted([PAGES, FILES, 'workbox-precache', 'someone-else']));
  });
});

describe('the service worker: what is not its business', () => {
  it('leaves everything but this site\'s own GET requests to the browser', () => {
    const sw = boot();
    const left = {
      post: sw.file('/_expo/static/js/web/entry-bbbbbbbbbbbbbbbb.js', { method: 'POST' }),
      // A sound or video being played asks for a byte range, which a kept whole file cannot answer.
      range: sw.file('/assets/sounds/ring.0123456789abcdef.mp3', { headers: new Headers({ Range: 'bytes=0-1' }) }),
      // Chrome with its developer tools open can send this one, and fetching it fails.
      onlyIfCached: sw.file('/assets/a.0123456789abcdef.png', { cache: 'only-if-cached', mode: 'cors' }),
      api: sw.file('/api/thing'),
      developmentBundle: sw.file('/node_modules/expo-router/entry.bundle?platform=web&dev=true'),
    };
    for (const [name, outcome] of Object.entries(left)) assert.equal(outcome.handled, false, name);
    assert.deepEqual(sw.fetched, []);
  });

  it('does not touch a request for another site, not even one that looks like an app file', () => {
    const sw = boot();
    let answered = false;
    sw.handlers.get('fetch')!({
      request: { method: 'GET', mode: 'cors', cache: 'default', headers: new Headers(), url: 'https://firestore.googleapis.com/assets/x.0123456789abcdef.js' },
      respondWith: () => void (answered = true),
      waitUntil: () => {},
    });
    assert.equal(answered, false);
    assert.deepEqual(sw.fetched, []);
  });
});

describe('the service worker: the page', () => {
  it('gives the network\'s page, and keeps a copy for when there is no network', async () => {
    const sw = boot(() => ok('<html>v1</html>'));
    const online = sw.page('/chat/abc');
    assert.equal(await (await online.response!).text(), '<html>v1</html>');
    await online.settle();
    assert.deepEqual(sw.stored(PAGES), ['/chat/abc']);

    sw.state.respond = offline;
    const away = sw.page('/chat/abc');
    assert.equal(await (await away.response!).text(), '<html>v1</html>');
  });

  it('opens the start page for an address it has never seen when there is no network', async () => {
    const sw = boot((url) => (url === `${ORIGIN}/` ? ok(HTML('<p>start</p>')) : ok('x')));
    await sw.lifecycle('install');
    sw.state.respond = offline;
    const response = await sw.page('/login').response!;
    assert.match(await response.text(), /<p>start<\/p>/);
  });

  it('says so, with a page of its own, when there is no network and nothing kept', async () => {
    const sw = boot(offline);
    const response = await sw.page('/').response!;
    assert.equal(response.status, 503);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.match(await response.text(), /No signal/);
  });

  it('gives the kept page when the network is slow, and keeps the new one when it arrives', async () => {
    const sw = boot(() => ok('<html>old</html>'));
    await sw.page('/').settle();
    sw.state.respond = () => new Promise((resolve) => setTimeout(() => resolve(ok('<html>new</html>')), 150));
    const slow = sw.page('/');
    assert.equal(await (await slow.response!).text(), '<html>old</html>', 'the kept page is not kept waiting');
    await slow.settle();
    assert.equal(await sw.kept(PAGES, '/'), '<html>new</html>', 'the next visit has the new page');
  });

  it('waits for a slow network when there is nothing kept to show', async () => {
    const sw = boot(() => new Promise((resolve) => setTimeout(() => resolve(ok('<html>first</html>')), 150)));
    assert.equal(await (await sw.page('/').response!).text(), '<html>first</html>');
  });

  it('passes on an error page and does not keep it', async () => {
    const sw = boot(() => ok('missing', 404));
    const answer = sw.page('/nowhere');
    assert.equal((await answer.response!).status, 404);
    await answer.settle();
    assert.deepEqual(sw.stored(PAGES), []);
  });

  it('keeps no more than a dozen pages', async () => {
    const sw = boot();
    for (let i = 0; i < 20; i++) await sw.page(`/p${i}`).settle();
    assert.equal(sw.stored(PAGES).length, 12);
    assert.ok(sw.stored(PAGES).includes('/p19'));
    assert.ok(!sw.stored(PAGES).includes('/p0'));
  });
});

describe('the service worker: the app\'s files', () => {
  const HASHED = '/_expo/static/js/web/entry-0123456789abcdef.js';

  it('fetches a file with a hashed name once and then never asks the network', async () => {
    const sw = boot();
    const first = sw.file(HASHED);
    assert.equal(await (await first.response!).text(), `body of ${ORIGIN}${HASHED}`);
    await first.settle();
    assert.deepEqual(sw.fetched, [HASHED]);
    const second = sw.file(HASHED);
    assert.equal(await (await second.response!).text(), `body of ${ORIGIN}${HASHED}`);
    assert.deepEqual(sw.fetched, [HASHED], 'the second request never reached the network');
  });

  it('knows the hashed names Expo gives code, fonts and pictures', async () => {
    const sw = boot();
    for (const path of [
      '/_expo/static/css/web-0123456789abcdef0123456789abcdef.css',
      '/assets/node_modules/@expo/vector-icons/Fonts/Ionicons.6148e7019854f3bde85b633cb88f3c25.ttf',
      '/assets/assets/images/icon.5a8a0123456789abcdef0123456789ab.png',
    ]) {
      await sw.file(path).response;
      await sw.file(path).response;
      assert.equal(sw.fetched.filter((fetched) => fetched === path).length, 1, path);
    }
  });

  it('does not keep a file that did not come', async () => {
    const sw = boot(() => ok('missing', 404));
    const answer = sw.file(HASHED);
    assert.equal((await answer.response!).status, 404);
    await answer.settle();
    assert.deepEqual(sw.stored(FILES), []);
  });

  it('gives the kept icon at once, and fetches a fresh one for next time', async () => {
    let version = 1;
    const sw = boot(() => ok(`icon v${version}`));
    await sw.file('/icons/icon-192.png').settle();
    version = 2;
    const again = sw.file('/icons/icon-192.png');
    assert.equal(await (await again.response!).text(), 'icon v1');
    await again.settle();
    assert.equal(await sw.kept(FILES, '/icons/icon-192.png'), 'icon v2');
  });

  it('waits for the network for a file it has never kept, and answers with an error when that fails', async () => {
    const sw = boot(offline);
    const answer = sw.file('/favicon.ico');
    assert.equal((await answer.response!).type, 'error');
  });

  it('keeps the newest of the files, and no more than a hundred and sixty', async () => {
    const sw = boot();
    for (let i = 0; i < 170; i++) await sw.file(`/assets/img/f${i}.0123456789abcdef.png`).response;
    assert.equal(sw.stored(FILES).length, 160);
    assert.ok(sw.stored(FILES).includes('/assets/img/f169.0123456789abcdef.png'));
    assert.ok(!sw.stored(FILES).includes('/assets/img/f0.0123456789abcdef.png'));
  });
});

describe('the service worker: files the page has loaded', () => {
  it('keeps the app files that the page names and are not kept yet, and nothing else', async () => {
    const sw = boot();
    await sw.file('/assets/known.0123456789abcdef.png').response;
    sw.fetched.length = 0;
    await sw.message({
      type: 'keep-files',
      urls: [
        `${ORIGIN}/assets/known.0123456789abcdef.png`,
        `${ORIGIN}/assets/fonts/New.0123456789abcdef.ttf?v=1`,
        `${ORIGIN}/_expo/static/js/web/other-fedcba9876543210.js`,
        'https://evil.example/assets/x.0123456789abcdef.js',
        `${ORIGIN}/assets/unhashed.png`,
        `${ORIGIN}/icons/icon-512.png`,
        `${ORIGIN}/api/secret.0123456789abcdef.json`,
        42,
        null,
      ],
    });
    assert.deepEqual(sorted(sw.fetched), ['/_expo/static/js/web/other-fedcba9876543210.js', '/assets/fonts/New.0123456789abcdef.ttf?v=1'].sort());
  });

  it('ignores a message that is not its own', async () => {
    const sw = boot();
    await sw.message({ type: 'something-else', urls: [`${ORIGIN}/assets/x.0123456789abcdef.png`] });
    await sw.message('keep-files');
    await sw.message(null);
    await sw.message({ type: 'keep-files', urls: 'not a list' });
    assert.deepEqual(sw.fetched, []);
  });
});
