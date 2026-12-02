/**
 * pwa.ts
 * The web version as an installed app (docs/PARCHMENT.md, "On a phone, and installed"). Three jobs, none of which needs the
 * phone app: starting the service worker (public/sw.js) that keeps SYPH's own files on the device, keeping the browser's offer
 * to install for the Me tab (Android, Chrome and Edge give one; iPhones and iPads never do), and telling which of the two ways to
 * install applies. Only app/_layout.web.tsx and components/profile/InstallSection.tsx use it. Everything takes the browser as an
 * argument, so it can be tried without one, and does nothing where there is none.
 */

/** Where the service worker lives. It sits at the root so that it may look after every page of the site. */
export const WORKER_FILE = '/sw.js';

export type InstallKind = 'installed' | 'prompt' | 'ios' | 'none';

export interface InstallEnv {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  /** `navigator.standalone`: true when an iPhone or iPad opened the page from the Home Screen. */
  navigatorStandalone?: boolean;
  /** `(display-mode: standalone)`: true for an installed app on Android, and in Chrome and Edge on a computer. */
  displayStandalone?: boolean;
  /** The browser has offered to install and the offer has not been used. */
  canPrompt?: boolean;
}

/** True when the page was opened from the Home Screen or the app list, not from a browser tab. */
export function isStandalone(env: InstallEnv): boolean {
  return env.navigatorStandalone === true || env.displayStandalone === true;
}

/** An iPhone, an iPod or an iPad, in any browser. An iPad in its default mode says it is a Mac, but a Mac has no touch screen. */
export function isIos(env: InstallEnv): boolean {
  if (/iPhone|iPad|iPod/.test(env.userAgent)) return true;
  return env.platform === 'MacIntel' && (env.maxTouchPoints ?? 0) > 1;
}

/**
 * What the Me tab should offer: nothing when SYPH is installed already, the browser's own install window when it gave one, the
 * steps for the Share menu on an iPhone or iPad, and nothing in a browser that cannot install a page.
 */
export function installKind(env: InstallEnv): InstallKind {
  if (isStandalone(env)) return 'installed';
  if (env.canPrompt) return 'prompt';
  if (isIos(env)) return 'ios';
  return 'none';
}

interface InstallPromptEvent {
  preventDefault(): void;
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export type InstallAnswer = 'accepted' | 'dismissed' | 'unavailable';

/**
 * The browser's offer to install (`beforeinstallprompt`) comes once, early, whether or not anything is listening, so it is kept
 * from the start and handed to the button in the Me tab when somebody gets there.
 */
export function createInstallOffer() {
  let waiting: InstallPromptEvent | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());

  return {
    watch(win: Pick<PwaWindow, 'addEventListener'>): void {
      win.addEventListener('beforeinstallprompt', (event) => {
        // The browser's own small bar would only appear once; the Me tab has the button.
        const offer = event as unknown as InstallPromptEvent;
        offer.preventDefault();
        waiting = offer;
        tell();
      });
      win.addEventListener('appinstalled', () => {
        waiting = null;
        tell();
      });
    },
    ready: (): boolean => waiting !== null,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async prompt(): Promise<InstallAnswer> {
      const event = waiting;
      if (!event) return 'unavailable';
      // An offer can be used once.
      waiting = null;
      tell();
      try {
        await event.prompt();
        return (await event.userChoice).outcome === 'accepted' ? 'accepted' : 'dismissed';
      } catch {
        return 'dismissed';
      }
    },
  };
}

export const installOffer = createInstallOffer();

interface BrowserLike {
  navigator?: { userAgent?: string; platform?: string; maxTouchPoints?: number; standalone?: boolean };
  matchMedia?: (query: string) => { matches: boolean };
}

/** What this browser says about itself. All empty where there is no browser, which reads as "nothing to offer". */
export function readInstallEnv(
  win: BrowserLike | undefined = typeof window === 'undefined' ? undefined : (window as unknown as BrowserLike),
  offer: { ready(): boolean } = installOffer
): InstallEnv {
  const nav = win?.navigator;
  let displayStandalone = false;
  try {
    displayStandalone = win?.matchMedia?.('(display-mode: standalone)').matches === true;
  } catch {
    // No matchMedia: not installed as far as anyone can tell.
  }
  return {
    userAgent: nav?.userAgent ?? '',
    platform: nav?.platform,
    maxTouchPoints: nav?.maxTouchPoints,
    navigatorStandalone: nav?.standalone,
    displayStandalone,
    canPrompt: offer.ready(),
  };
}

export interface WorkerRegistrationLike {
  active?: { postMessage(message: unknown): void } | null;
  update(): Promise<unknown>;
}

export interface PwaWindow {
  location: { protocol: string; hostname: string; origin: string };
  navigator: {
    serviceWorker?: {
      register(file: string, options?: { scope?: string; updateViaCache?: 'none' | 'all' | 'imports' }): Promise<WorkerRegistrationLike>;
      ready: Promise<WorkerRegistrationLike>;
    };
  };
  document: { readyState: string; visibilityState?: string; addEventListener(type: string, listener: () => void): void };
  addEventListener(type: string, listener: (event: Event) => void): void;
  performance?: { getEntriesByType(type: string): ReadonlyArray<{ name: string }> };
}

/** A service worker needs a page that is served over https, or from this computer itself while the app is being tried. */
export function canUseWorker(location: { protocol: string; hostname: string }): boolean {
  return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}

/**
 * The files of the app that the page has loaded so far (its code, fonts and pictures: their names change with their content).
 * The worker keeps them, so the next visit can open without a connection even though they were fetched before it was running.
 */
export function appFileUrls(names: readonly string[], origin: string, limit = 200): string[] {
  const found = new Set<string>();
  for (const name of names) {
    let url: URL;
    try {
      url = new URL(name, origin);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    if (!url.pathname.startsWith('/_expo/static/') && !url.pathname.startsWith('/assets/')) continue;
    found.add(url.href);
    if (found.size >= limit) break;
  }
  return [...found];
}

/**
 * Registers the service worker once the page has finished loading (so it never competes with the app for the connection), asks
 * it to keep what was loaded, and looks for a newer version whenever the app comes back to the front. Resolves to null, without
 * an error, where a worker cannot run.
 */
export async function registerWorker(win: PwaWindow): Promise<WorkerRegistrationLike | null> {
  const container = win.navigator.serviceWorker;
  if (!container || !canUseWorker(win.location)) return null;
  if (win.document.readyState !== 'complete') {
    await new Promise<void>((resolve) => win.addEventListener('load', () => resolve()));
  }
  try {
    const registration = await container.register(WORKER_FILE, { scope: '/', updateViaCache: 'none' });
    win.document.addEventListener('visibilitychange', () => {
      if (win.document.visibilityState === 'visible') registration.update().catch(() => {});
    });
    const ready = await container.ready;
    const names = (win.performance?.getEntriesByType('resource') ?? []).map((entry) => entry.name);
    ready.active?.postMessage({ type: 'keep-files', urls: appFileUrls(names, win.location.origin) });
    return registration;
  } catch (error) {
    console.warn('SYPH could not start its offline copy:', error);
    return null;
  }
}

/** Called once from app/_layout.web.tsx. The worker is for a production build only: a development server's files keep their names. */
export function startPwa(win: PwaWindow, options: { production: boolean }, offer: { watch: typeof installOffer.watch } = installOffer): void {
  offer.watch(win);
  if (options.production) void registerWorker(win);
}
