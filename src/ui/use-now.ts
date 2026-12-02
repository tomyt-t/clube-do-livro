import { useEffect, useState } from 'react';

/**
 * The time, kept fresh on this device: what depends on the clock (time left,
 * the page to be at) updates on its own. Nothing is fetched.
 */
export function useNow(everyMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, everyMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [everyMs]);
  return now;
}
