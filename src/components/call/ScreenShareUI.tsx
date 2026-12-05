/**
 * ScreenShareUI.tsx
 * Screen sharing is drawn by the browser's call screens only (ScreenShareUI.web.tsx). A phone gets nothing; this file exists so that
 * the project's type-check can read the web screens against the same names.
 */

import type { ReactElement } from 'react';

export const ShareScreenButton = (): ReactElement | null => null;
export const ShareBanner = (): ReactElement | null => null;
export const RemoteScreen = (_props: { style?: object }): ReactElement | null => null;
export const RemoteCursorOverlay = (): ReactElement | null => null;
/** Whether someone's shared screen is being shown to me. */
export const useIsViewingShare = (): boolean => false;
