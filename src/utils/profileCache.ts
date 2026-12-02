/**
 * profileCache.ts
 * Pure helpers for the on-device copy of the signed-in user's profile (see services/profileCache.ts).
 * Kept free of React Native imports so it can be unit tested.
 */

import type { UserProfile } from '../types';

/** The fields the app needs before the network has answered. */
export type CachedProfile = Pick<
  UserProfile,
  'uid' | 'username' | 'usernameLowercase' | 'displayName' | 'theme' | 'accentHue' | 'shapes'
>;

/** Bump when the shape changes, so an older copy is ignored instead of misread. */
export const PROFILE_CACHE_VERSION = 1;

export const profileCacheKey = (uid: string) => `syph.profile.v${PROFILE_CACHE_VERSION}.${uid}`;

const optionalString = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** A saved colour-wheel hue: a number, null for "the theme's own accent", or undefined when none was saved. */
const optionalHue = (value: unknown): number | null | undefined => {
  if (value === null) return null;
  return typeof value === 'number' && Number.isFinite(value) ? ((Math.round(value) % 360) + 360) % 360 : undefined;
};

/**
 * Saved outlines: an object, null for "the plain look", or undefined when none were saved. The fields inside are not checked here
 * (utils do not import each other); the shape provider reads them through `shapesOf`, which fixes anything unreadable.
 */
const optionalShapes = (value: unknown): UserProfile['shapes'] => {
  if (value === null) return null;
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as UserProfile['shapes']) : undefined;
};

/** What gets stored: only plain strings, numbers and the outline settings, never timestamps. */
export function serializeProfile(profile: UserProfile): string {
  const cached: CachedProfile = {
    uid: profile.uid,
    username: profile.username,
    usernameLowercase: profile.usernameLowercase,
    displayName: profile.displayName,
    theme: profile.theme,
    accentHue: profile.accentHue,
    shapes: profile.shapes,
  };
  return JSON.stringify(cached);
}

/**
 * Reads a stored copy back. Returns null for anything that is missing, corrupt, or belongs to a different account,
 * in which case the caller just waits for the server like before.
 */
export function parseCachedProfile(raw: string | null | undefined, uid: string): CachedProfile | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object') return null;
    if (data.uid !== uid) return null;
    const username = optionalString(data.username);
    if (!username) return null;
    return {
      uid,
      username,
      usernameLowercase: optionalString(data.usernameLowercase),
      displayName: optionalString(data.displayName) || username,
      theme: optionalString(data.theme),
      accentHue: optionalHue(data.accentHue),
      shapes: optionalShapes(data.shapes),
    };
  } catch {
    return null;
  }
}
