/**
 * signedOut.ts
 * When a signed-in person becomes signed out. Pure logic, unit tested in Node.
 *
 * Logging out used to rely on the Logout button sending the person to the login page itself, after `logout()` finished. If that
 * handler did not get that far (an error part-way, or the button's screen gone first), the person was left on the Me tab with
 * no chats. The app now also watches the sign-in itself (hooks/useSignedOutRedirect.ts), so however the session ends, the login
 * page follows.
 */

/** True once, on the change from signed in to signed out. Not while the first sign-in state is still being read. */
export function leftSession(
  previousUid: string | null | undefined,
  uid: string | null | undefined,
  isLoading: boolean
): boolean {
  return !isLoading && !!previousUid && !uid;
}
