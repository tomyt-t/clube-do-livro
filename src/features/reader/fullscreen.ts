import { useCallback, useEffect, useState } from 'react';

import { loadPrefs } from './prefs';

/** Not every browser lets a page take the whole screen (phones on iOS do not). */
export function canFullscreen(): boolean {
  return typeof document !== 'undefined' && document.fullscreenEnabled;
}

function isFullscreen(): boolean {
  return typeof document !== 'undefined' && document.fullscreenElement !== null;
}

/** The whole site goes full screen, so the reader on top of it fills the display. */
export function enterFullscreen() {
  if (!canFullscreen() || isFullscreen()) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
    // Refused (no gesture, or not allowed here): the reader still fills the window.
  });
}

export function exitFullscreen() {
  if (!isFullscreen()) return;
  document.exitFullscreen().catch(() => undefined);
}

/**
 * Called from the click that opens the book: browsers only grant the whole
 * screen in answer to a gesture. Skipped when the person turned it off.
 */
export function enterFullscreenIfWanted() {
  if (loadPrefs().fullscreen) enterFullscreen();
}

/** Set when the reader goes away, so the screen is given back unless it comes right back. */
let leaving: number | undefined;

/**
 * Gives the screen back when the page of the book goes away, whether it
 * opened or not (the screen is taken by the click, before the book loads).
 */
export function useScreenGivenBack() {
  useEffect(() => {
    // In development React mounts twice in a row: that is not leaving.
    window.clearTimeout(leaving);
    return () => {
      leaving = window.setTimeout(exitFullscreen, 0);
    };
  }, []);
}

/** Whether the display is taken, and a way to take or give it back. */
export function useFullscreen() {
  const [active, setActive] = useState(isFullscreen);

  useEffect(() => {
    const update = () => {
      setActive(isFullscreen());
    };
    document.addEventListener('fullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);

  const toggle = useCallback(() => {
    if (isFullscreen()) exitFullscreen();
    else enterFullscreen();
    return !isFullscreen();
  }, []);

  return { active, available: canFullscreen(), toggle };
}
