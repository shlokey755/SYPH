/**
 * useSignedOutRedirect.ts
 * Sends the person to the login page the moment their session ends (Logout, or an account that is gone), whatever screen they are
 * on. Used once, by the root layout of the phone and of the browser version.
 */

import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { leftSession } from '../utils/signedOut';

export function useSignedOutRedirect(uid: string | null | undefined, isLoading: boolean): void {
  const router = useRouter();
  const previous = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (leftSession(previous.current, uid, isLoading)) router.replace('/(auth)/login');
    if (!isLoading) previous.current = uid ?? null;
  }, [uid, isLoading, router]);
}
