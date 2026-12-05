/**
 * appIcon.ts
 * Which launcher icon belongs to which theme. Pure logic, unit tested in Node.
 *
 * The icons themselves are declared in app.json under the "@variant-systems/expo-dynamic-app-icon" plugin: one entry
 * per theme, and the entry's name is the theme id. tests/unit/appIcon.test.ts checks that app.json and this table agree,
 * because a theme with no matching icon silently falls back to the default icon on Android.
 */

import type { ThemeOption } from '../hooks/themeContext';

/** Theme id -> name of its icon in app.json. Typed as a Record, so adding a theme without an icon fails typecheck. */
export const ICON_FOR_THEME: Record<ThemeOption, string> = {
  cyber: 'cyber',
  monochrome: 'monochrome',
  candy: 'candy',
  ocean: 'ocean',
  forest: 'forest',
  sunset: 'sunset',
};

/**
 * Whether a theme is dark. The colour wheel makes a hue into a different accent on a dark theme than on a light one (see
 * accentColor.ts), which scripts/make-hue-icons.py needs to paint each theme's 12 wheel icons. Typed as a Record so a new theme
 * must say; the test checks it against the `isDark` of the theme itself.
 */
export const THEME_IS_DARK: Record<ThemeOption, boolean> = {
  cyber: true,
  monochrome: false,
  candy: false,
  ocean: true,
  forest: true,
  sunset: true,
};

export const iconForTheme = (theme: ThemeOption): string => ICON_FOR_THEME[theme];

/** Skip the native call when the icon is already the one we last set (it would only cause a needless change). */
export const shouldChangeIcon = (last: string | null | undefined, next: string): boolean => last !== next;
