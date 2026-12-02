/**
 * iosSplash.ts
 * The launch screens of the installed web version on an iPhone or iPad. iOS shows a picture while an app from the Home Screen
 * starts, and picks it by the exact size and pixel ratio of the screen, so there is one picture per screen size (public/splash,
 * drawn by scripts/make-pwa-assets.py from the list in iosScreens.json, which is why that list is not a TypeScript file). app/+html.tsx links them; this file says how.
 * Pure, so the tests can check every link against its file.
 */

export interface IosScreen {
  /** The file name without .png. */
  name: string;
  /** The screen in portrait, in CSS points. */
  width: number;
  height: number;
  /** Pixels per point. */
  ratio: number;
}

export function splashFile(screen: IosScreen): string {
  return `/splash/${screen.name}.png`;
}

/** The media query that makes iOS pick the picture for this screen, held upright. */
export function splashMedia(screen: IosScreen): string {
  return `(device-width: ${screen.width}px) and (device-height: ${screen.height}px) and (-webkit-device-pixel-ratio: ${screen.ratio}) and (orientation: portrait)`;
}

/** The size of the picture in pixels. */
export function splashPixels(screen: IosScreen): { width: number; height: number } {
  return { width: screen.width * screen.ratio, height: screen.height * screen.ratio };
}
