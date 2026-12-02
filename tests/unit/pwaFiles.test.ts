import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { WORKER_FILE } from '../../src/services/pwa.ts';
import { splashFile, splashMedia, splashPixels, type IosScreen } from '../../src/utils/iosSplash.ts';

// What makes the web version installable is files, and a file that is missing or the wrong size fails quietly on somebody's
// phone. These checks run from the repository root, like the other tests.

const read = (path: string) => readFileSync(path, 'utf8');
const json = <T,>(path: string) => JSON.parse(read(path)) as T;

/** A PNG's size and kind, read from its header: 2 is plain colour, 3 a palette, 6 colour with transparency. */
function png(path: string) {
  const bytes = readFileSync(path);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path} is a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25] };
}

interface Manifest {
  id: string;
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  theme_color: string;
  background_color: string;
  icons: { src: string; sizes: string; type: string; purpose: string }[];
}

const manifest = json<Manifest>('public/manifest.webmanifest');
const screens = json<IosScreen[]>('src/utils/iosScreens.json');
const html = read('src/app/+html.tsx');
const publicFile = (url: string) => `public${url}`;

describe('the manifest', () => {
  it('names the app and opens it full screen from the start of the site', () => {
    assert.equal(manifest.name, 'SYPH');
    assert.equal(manifest.short_name, 'SYPH');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.id, '/');
    assert.equal(manifest.display, 'standalone');
  });

  it('has the colours of the map, the ones the browser tab already uses', () => {
    const web = json<{ expo: { web: { themeColor: string; backgroundColor: string } } }>('app.json').expo.web;
    assert.equal(manifest.theme_color, web.themeColor);
    assert.equal(manifest.background_color, web.backgroundColor);
    assert.match(html, new RegExp(`name="theme-color" content="${web.themeColor}"`));
  });

  it('lists icons that exist and are the size they say, with one that survives being cut round', () => {
    const purposes = manifest.icons.map((icon) => `${icon.purpose}:${icon.sizes}`);
    assert.ok(purposes.includes('any:192x192'));
    assert.ok(purposes.includes('any:512x512'));
    assert.ok(purposes.includes('maskable:512x512'));
    for (const icon of manifest.icons) {
      assert.equal(icon.type, 'image/png');
      assert.ok(existsSync(publicFile(icon.src)), `${icon.src} exists`);
      const { width, height } = png(publicFile(icon.src));
      assert.equal(`${width}x${height}`, icon.sizes, icon.src);
    }
  });
});

describe('the Home Screen of an iPhone or iPad', () => {
  it('has an icon that is 180 points square and has no transparency (iOS would fill it with black)', () => {
    const { width, height, colorType } = png('public/icons/apple-touch-icon.png');
    assert.deepEqual([width, height], [180, 180]);
    assert.ok(colorType === 2 || colorType === 3, `colour type ${colorType} has no alpha channel`);
  });

  it('is linked from the page with the tags iOS reads', () => {
    assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png"/);
    assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
    assert.match(html, /name="mobile-web-app-capable" content="yes"/);
    assert.match(html, /name="apple-mobile-web-app-title" content="SYPH"/);
    assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="black"/);
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /interactive-widget=resizes-content/);
  });

  it('has a launch screen for every screen size it lists, of exactly the right size, and none left over', () => {
    assert.ok(screens.length >= 10);
    for (const screen of screens) {
      const file = publicFile(splashFile(screen));
      assert.ok(existsSync(file), `${file} exists`);
      const { width, height } = png(file);
      assert.deepEqual({ width, height }, splashPixels(screen), screen.name);
      assert.ok(screen.height > screen.width, `${screen.name} is held upright`);
    }
    const wanted = screens.map((screen) => `${screen.name}.png`).sort();
    assert.deepEqual(readdirSync('public/splash').sort(), wanted);
  });

  it('picks each launch screen by a media query of its own', () => {
    const queries = screens.map(splashMedia);
    assert.equal(new Set(queries).size, queries.length);
    assert.equal(new Set(screens.map((screen) => screen.name)).size, screens.length);
    assert.equal(
      splashMedia({ name: 'x', width: 393, height: 852, ratio: 3 }),
      '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)'
    );
  });

  it('is made from the same list in the page and in the drawing script', () => {
    assert.match(html, /from '\.\.\/utils\/iosScreens\.json'/);
    assert.match(html, /rel="apple-touch-startup-image"/);
    assert.match(read('scripts/make-pwa-assets.py'), /iosScreens\.json/);
  });
});

describe('the service worker file', () => {
  it('is where the page looks for it and is a script the browser can run', () => {
    assert.equal(WORKER_FILE, '/sw.js');
    assert.ok(existsSync(publicFile(WORKER_FILE)));
    assert.doesNotThrow(() => new vm.Script(read('public/sw.js')));
    for (const event of ['install', 'activate', 'fetch', 'message']) {
      assert.match(read('public/sw.js'), new RegExp(`addEventListener\\('${event}'`), event);
    }
  });

  it('does not keep anything that sends or holds a person\'s data', () => {
    const source = read('public/sw.js');
    assert.doesNotMatch(source, /method\s*[!=]==?\s*'(POST|PUT|PATCH|DELETE)'/);
    assert.match(source, /request\.method !== 'GET'/);
    assert.match(source, /url\.origin !== self\.location\.origin/);
  });
});

describe('the hosting', () => {
  const hosting = json<{
    hosting: { public: string; rewrites: { source: string; destination: string }[]; headers: { source: string; headers: { key: string; value: string }[] }[] };
  }>('firebase.json').hosting;
  const header = (source: string, key: string) => hosting.headers.find((rule) => rule.source === source)?.headers.find((entry) => entry.key === key)?.value;

  it('asks the browser to check for a new service worker, manifest and start page every time', () => {
    assert.equal(header('/sw.js', 'Cache-Control'), 'no-cache');
    assert.equal(header('/manifest.webmanifest', 'Cache-Control'), 'no-cache');
    assert.equal(header('/index.html', 'Cache-Control'), 'no-cache');
    assert.equal(header('/', 'Cache-Control'), 'no-cache');
  });

  it('serves the manifest as a manifest, and lets the browser keep files whose names change with their content', () => {
    assert.equal(header('/manifest.webmanifest', 'Content-Type'), 'application/manifest+json');
    assert.equal(header('/_expo/static/**', 'Cache-Control'), 'public, max-age=31536000, immutable');
  });

  it('still sends every other address to the app, and still publishes the export', () => {
    assert.equal(hosting.public, 'dist');
    assert.deepEqual(hosting.rewrites.at(-1), { source: '**', destination: '/index.html' });
  });
});
