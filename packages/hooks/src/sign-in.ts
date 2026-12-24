import { useCallback, useEffect, useState } from "react";

/**
 * Apple's Hide My Email (#5775): an account signed in with Apple whose
 * address is the relay Apple made up, which no chapter's invite or roster
 * knows.
 */
export function isApplePrivateRelay(email: string | null | undefined): boolean {
  return /@privaterelay\.appleid\.com$/i.test(email?.trim() ?? "");
}

/** "0:42", as the boards count a wait down. */
export function countdownClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * The seconds before Send again is offered, counting down from `initial`,
 * and `restart` for after a new email goes out (GoTrue allows one a minute).
 * Zero means it can be sent. Counted from a deadline, not by ticks, so time
 * spent in Mail (an app in the background, a suspended tab) still counts.
 */
export function useSendAgainCountdown(
  initial: number,
  now: () => number = Date.now,
): {
  seconds: number;
  restart: (seconds: number) => void;
} {
  const [until, setUntil] = useState(() => now() + Math.max(0, initial) * 1000);
  // A tick only makes the hook read the clock again; the seconds are always
  // what is left until the deadline.
  const [, setTick] = useState(0);
  const seconds = Math.max(0, Math.ceil((until - now()) / 1000));
  const waiting = seconds > 0;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting, until]);
  const restart = useCallback(
    (next: number) => setUntil(now() + Math.max(0, next) * 1000),
    [now],
  );
  return { seconds, restart };
}
