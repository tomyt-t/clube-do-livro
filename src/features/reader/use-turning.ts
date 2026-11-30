import { useEffect, useRef, type PointerEvent, type RefObject, type WheelEvent } from 'react';

/** Movement below this (in pixels) is a tap, not a swipe. */
const SLOP = 8;
/** A press longer than this is not a tap. */
const TAP_MS = 600;
/** A swipe turns the page past this share of the screen, or when it is quick. */
const TURN_SHARE = 0.2;
const QUICK_MS = 300;
const QUICK_PX = 40;
/** A tap this far in from either edge turns the page; in the middle, it calls the bars. */
const EDGE_SHARE = 0.3;
/** At either end of the book, the page follows the finger only a little. */
const RESISTANCE = 4;
/** Scrolling this much turns a page, then waits before turning another. */
const WHEEL_PX = 50;
const WHEEL_REST_MS = 450;

export interface Turning {
  /** Turns leaves forward (or back, when negative). */
  turn: (leaves: number) => void;
  canTurn: (leaves: number) => boolean;
  /** A tap in the middle of the page. */
  tapMiddle: () => void;
}

interface Gesture {
  id: number;
  x: number;
  y: number;
  at: number;
  swiping: boolean;
}

/**
 * Turning pages by touch and mouse: a swipe that the page follows, a tap or
 * click near either edge, and the wheel (scrolling down turns forward).
 */
export function useTurnGestures(track: RefObject<HTMLElement | null>, turning: Turning) {
  const gesture = useRef<Gesture | null>(null);
  const wheel = useRef({ sum: 0, restUntil: 0 });

  /** The leaves follow the finger; `null` lets them settle into place. */
  const follow = (distance: number | null) => {
    const element = track.current;
    if (!element) return;
    element.style.setProperty('--drag', `${String(distance ?? 0)}px`);
    element.toggleAttribute('data-dragging', distance !== null);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const { pointerId: id, clientX: x, clientY: y, timeStamp: at } = event;
    gesture.current = { id, x, y, at, swiping: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (current?.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - current.x, event.clientY - current.y];
    if (!current.swiping) {
      if (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(dy)) return;
      current.swiping = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    follow(turning.canTurn(dx < 0 ? 1 : -1) ? dx : dx / RESISTANCE);
  };

  const endSwipe = (event: PointerEvent<HTMLElement>, dx: number, pressed: number) => {
    follow(null);
    const quick = pressed < QUICK_MS && Math.abs(dx) > QUICK_PX;
    const far = Math.abs(dx) > event.currentTarget.clientWidth * TURN_SHARE;
    if (quick || far) turning.turn(dx < 0 ? 1 : -1);
  };

  const tap = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - left) / width;
    if (share < EDGE_SHARE) turning.turn(-1);
    else if (share > 1 - EDGE_SHARE) turning.turn(1);
    else turning.tapMiddle();
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (current?.id !== event.pointerId) return;
    gesture.current = null;
    const [dx, dy] = [event.clientX - current.x, event.clientY - current.y];
    const pressed = event.timeStamp - current.at;
    if (current.swiping) endSwipe(event, dx, pressed);
    else if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP && pressed < TAP_MS) tap(event);
  };

  const onPointerCancel = () => {
    gesture.current = null;
    follow(null);
  };

  const onWheel = (event: WheelEvent<HTMLElement>) => {
    const state = wheel.current;
    if (event.ctrlKey || event.timeStamp < state.restUntil) return;
    const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    state.sum = Math.sign(delta) === Math.sign(state.sum) ? state.sum + delta : delta;
    if (Math.abs(state.sum) < WHEEL_PX) return;
    turning.turn(state.sum > 0 ? 1 : -1);
    wheel.current = { sum: 0, restUntil: event.timeStamp + WHEEL_REST_MS };
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onWheel };
}

export interface ReaderKeys {
  turn: (leaves: number) => void;
  first: () => void;
  last: () => void;
  toggleFullscreen: () => void;
  close: () => void;
}

/** What each key does; with Shift, the space bar goes back. */
function actionFor(event: KeyboardEvent, keys: ReaderKeys): (() => void) | null {
  const forward = () => {
    keys.turn(1);
  };
  const back = () => {
    keys.turn(-1);
  };
  const actions: Record<string, () => void> = {
    ArrowRight: forward,
    ArrowDown: forward,
    PageDown: forward,
    ' ': event.shiftKey ? back : forward,
    ArrowLeft: back,
    ArrowUp: back,
    PageUp: back,
    Home: keys.first,
    End: keys.last,
    f: keys.toggleFullscreen,
    F: keys.toggleFullscreen,
    Escape: keys.close,
  };
  return actions[event.key] ?? null;
}

/** Keyboard reading: arrows, space and Page Up/Down turn; F takes the screen; Esc leaves. */
export function useReaderKeys(keys: ReaderKeys) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The page slider answers its own keys, and the space bar presses a focused button.
      const { target } = event;
      const pressing =
        event.key === ' ' && target instanceof Element && target.closest('button, a') !== null;
      const onControl = target instanceof HTMLInputElement || pressing;
      if (onControl || event.altKey || event.ctrlKey || event.metaKey) return;
      const action = actionFor(event, latest.current);
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);
}
