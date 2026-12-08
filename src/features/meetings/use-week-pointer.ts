import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

import type { Drag, Hold, WeekPoint } from './calendar-edit';
import { pointOn } from './week-layout';

/** On a touch screen a press held this long drags, as in calendar apps; a shorter one scrolls or taps. */
const LONG_PRESS_MS = 380;
/** A mouse moving this far (px) with the button down drags instead of clicking. */
const DRAG_START_PX = 4;
/** A finger moving this far before the long press is scrolling the page. */
const TOUCH_SLOP_PX = 10;

/** What the week does with presses, drags and taps. */
export interface WeekGestures {
  /** What pressing `target` takes hold of; null for nothing. */
  holdAt: (target: HTMLElement, at: WeekPoint, touch: boolean) => Hold | null;
  /** The drag a hold makes with the pointer at `to`. */
  dragOf: (hold: Hold, to: WeekPoint) => Drag | null;
  onDragStart: () => void;
  /** A press let go without dragging: a click or a tap. */
  onTap: (hold: Hold) => void;
  onDrop: (drag: Drag) => void;
  /** A mouse moving over the week with no button down, or leaving it (null). */
  onHover: (at: WeekPoint | null) => void;
}

interface Press {
  pointerId: number;
  touch: boolean;
  x: number;
  y: number;
  hold: Hold;
  /** Dragging, past the long press or the mouse's first pixels. */
  active: boolean;
  timer?: number;
}

/** What moving the pointer this far means, before the press drags. */
function movedTo(press: Press, x: number, y: number): 'drag' | 'scroll' | null {
  const distance = Math.hypot(x - press.x, y - press.y);
  if (press.touch) return distance > TOUCH_SLOP_PX ? 'scroll' : null;
  return distance >= DRAG_START_PX ? 'drag' : null;
}

function capture(element: HTMLElement | null, pointerId: number) {
  try {
    element?.setPointerCapture(pointerId);
  } catch {
    // The pointer is already gone: the drag ends with it.
  }
}

/** The latest `value`, for handlers that outlive the render they were made in. */
function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return latest;
}

/** While a press drags, a finger must not scroll the page too. */
function useNoScrollWhileDragging(
  body: RefObject<HTMLElement | null>,
  pressRef: RefObject<Press | null>,
) {
  useEffect(() => {
    const element = body.current;
    const hold = (event: TouchEvent) => {
      if (pressRef.current?.active) event.preventDefault();
    };
    element?.addEventListener('touchmove', hold, { passive: false });
    return () => {
      element?.removeEventListener('touchmove', hold);
    };
  }, [body, pressRef]);
}

/**
 * Dragging on the week, as in calendar apps: with a mouse, a press that
 * moves drags; on a touch screen, a press held still for a moment does
 * (a quick one scrolls the page or taps). The edges of a slot drag at once.
 */
export function useWeekPointer(body: RefObject<HTMLElement | null>, gestures: WeekGestures) {
  const latest = useLatest(gestures);
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  useNoScrollWhileDragging(body, press);

  const dragAt = (p: Press, x: number, y: number) => {
    const to = pointOn(body.current, x, y);
    return to ? latest.current.dragOf(p.hold, to) : null;
  };

  const activate = (p: Press, x: number, y: number) => {
    p.active = true;
    capture(body.current, p.pointerId);
    latest.current.onDragStart();
    setDrag(dragAt(p, x, y));
  };

  const release = () => {
    window.clearTimeout(press.current?.timer);
    press.current = null;
  };

  const holdStill = (p: Press) => {
    p.timer = window.setTimeout(() => {
      if (press.current !== p) return;
      if ('vibrate' in navigator) navigator.vibrate(8);
      activate(p, p.x, p.y);
    }, LONG_PRESS_MS);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || press.current) return;
    const { clientX: x, clientY: y, pointerId } = event;
    const touch = event.pointerType !== 'mouse';
    const at = pointOn(body.current, x, y);
    const hold = at && latest.current.holdAt(event.target as HTMLElement, at, touch);
    if (!hold) return;
    const p: Press = { pointerId, touch, x, y, hold, active: false };
    press.current = p;
    if (!touch) capture(body.current, pointerId);
    else if (hold.kind === 'slot' && hold.part !== 'body') activate(p, x, y);
    else holdStill(p);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const p = press.current;
    const { clientX: x, clientY: y } = event;
    if (p?.pointerId !== event.pointerId) {
      if (event.pointerType === 'mouse') latest.current.onHover(pointOn(body.current, x, y));
      return;
    }
    if (p.active) {
      setDrag(dragAt(p, x, y));
      return;
    }
    const moved = movedTo(p, x, y);
    if (moved === 'scroll') release();
    if (moved === 'drag') activate(p, x, y);
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const p = press.current;
    if (p?.pointerId !== event.pointerId) return;
    release();
    if (!p.active) {
      latest.current.onTap(p.hold);
      return;
    }
    const dropped = dragAt(p, event.clientX, event.clientY);
    setDrag(null);
    if (dropped) latest.current.onDrop(dropped);
  };

  const onPointerCancel = (event: PointerEvent<HTMLElement>) => {
    if (press.current?.pointerId !== event.pointerId) return;
    release();
    setDrag(null);
  };

  const onPointerLeave = () => {
    if (!press.current) latest.current.onHover(null);
  };

  return {
    drag,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onPointerLeave },
  };
}
