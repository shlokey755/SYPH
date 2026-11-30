/**
 * shapeContext.tsx
 * The outlines the person chose in the Me tab (Silhouettes, Edges & angles): one outline per group of parts, plus the number of
 * sides of "custom", how soft the corners are and how far polygons are turned. Rules and defaults are in utils/shapeSettings.ts.
 *
 * Kept like the theme: on the device (instant on launch) and on the profile (users/{uid}.shapes, `null` for the plain look). The
 * profile wins once per sign-in, so a new phone starts with the same look; an account that never saved any keeps what this phone
 * has. Without a provider (the browser version, tests) every part is the plain sharp square it always was.
 * Phone only: the browser version has its own look.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { patchCachedProfile } from '../services/profileCache';
import { saveShapes } from '../services/userService';
import {
  ResolvedShape,
  ShapeGroup,
  ShapeKind,
  ShapeSettings,
  defaultShapes,
  isDefaultShapes,
  resolveShape,
  shapesOf,
} from '../utils/shapeSettings';
import { useAuth } from './useAuth';

const STORAGE_KEY = 'syph.shapes';

interface ShapeContextType {
  settings: ShapeSettings;
  setKind: (group: ShapeGroup, kind: ShapeKind) => void;
  setSides: (sides: number) => void;
  setSoftness: (softness: number) => void;
  setTilt: (tilt: number) => void;
  /** Back to the plain look: every part a sharp square. */
  reset: () => void;
}

const noop = () => {};
const PLAIN: ShapeContextType = {
  settings: defaultShapes(),
  setKind: noop,
  setSides: noop,
  setSoftness: noop,
  setTilt: noop,
  reset: noop,
};

const ShapeContext = createContext<ShapeContextType>(PLAIN);

export const ShapeProvider = ({ children }: { children: React.ReactNode }) => {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const profileShapes = currentUser?.shapes;

  const [settings, setSettings] = useState<ShapeSettings>(defaultShapes);
  const profileAppliedFor = useRef<string | null>(null);

  // Device copy: the right look immediately on launch, before the profile has loaded.
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (profileAppliedFor.current !== null || !stored) return;
        try {
          setSettings(shapesOf(JSON.parse(stored)));
        } catch {
          // an unreadable copy is ignored
        }
      })
      .catch(() => {});
  }, []);

  // The profile wins after sign-in (applied once per sign-in, not on every profile update).
  useEffect(() => {
    if (!uid) {
      profileAppliedFor.current = null;
      return;
    }
    if (profileAppliedFor.current === uid) return;
    profileAppliedFor.current = uid;
    if (profileShapes === undefined) return;
    const next = profileShapes === null ? defaultShapes() : shapesOf(profileShapes);
    setSettings(next);
    (isDefaultShapes(next) ? AsyncStorage.removeItem(STORAGE_KEY) : AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))).catch(() => {});
  }, [uid, profileShapes]);

  const commit = useCallback(
    (next: ShapeSettings) => {
      setSettings(next);
      const plain = isDefaultShapes(next);
      (plain ? AsyncStorage.removeItem(STORAGE_KEY) : AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next))).catch(() => {});
      if (uid) {
        // The copy of the profile kept on the device is what the next start reads first: keep it in step.
        patchCachedProfile(uid, { shapes: plain ? null : next }).catch(() => {});
        saveShapes(uid, plain ? null : next).catch((e) => console.warn('Could not save the outlines to the profile:', e));
      }
    },
    [uid]
  );

  const value = useMemo<ShapeContextType>(
    () => ({
      settings,
      setKind: (group, kind) => commit(shapesOf({ ...settings, kinds: { ...settings.kinds, [group]: kind } })),
      setSides: (sides) => commit(shapesOf({ ...settings, sides })),
      setSoftness: (softness) => commit(shapesOf({ ...settings, softness })),
      setTilt: (tilt) => commit(shapesOf({ ...settings, tilt })),
      reset: () => commit(defaultShapes()),
    }),
    [settings, commit]
  );

  return <ShapeContext.Provider value={value}>{children}</ShapeContext.Provider>;
};

export const useShapes = () => useContext(ShapeContext);

/** What one group of parts draws. The same object is returned until that group's look changes. */
export function useShape(group: ShapeGroup): ResolvedShape {
  const { settings } = useShapes();
  const kind = settings.kinds[group];
  return useMemo(
    () => resolveShape(settings, group),
    // `settings` changes whenever any group does; the look of this group depends only on these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [group, kind, settings.sides, settings.softness, settings.tilt]
  );
}
