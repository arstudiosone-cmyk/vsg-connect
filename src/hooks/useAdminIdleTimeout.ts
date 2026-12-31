import { useEffect, useRef, useState } from 'react';

const DEFAULT_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_WARNING_BEFORE_MS = 2 * 60 * 1000; // 2 minutes warning

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

export function useAdminIdleTimeout(params: {
  enabled: boolean;
  timeoutMs?: number;
  warningBeforeMs?: number;
  onTimeout: () => void;
}): { showWarning: boolean; remainingSeconds: number; extendSession: () => void } {
  const {
    enabled,
    timeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
    warningBeforeMs = DEFAULT_WARNING_BEFORE_MS,
    onTimeout,
  } = params;

  const [showWarning, setShowWarning] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(Math.round(warningBeforeMs / 1000));
  const lastActivityRef = useRef<number>(Date.now());
  const timedOutRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  const extendSession = () => {
    lastActivityRef.current = Date.now();
    timedOutRef.current = false;
    setShowWarning(false);
    setRemainingSeconds(Math.round(warningBeforeMs / 1000));
  };

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setShowWarning(false);
      timedOutRef.current = false;
      return;
    }

    lastActivityRef.current = Date.now();
    timedOutRef.current = false;

    const recordActivity = () => {
      if (timedOutRef.current) return;
      lastActivityRef.current = Date.now();
      setShowWarning((prev) => (prev ? false : prev));
    };

    for (const evt of ACTIVITY_EVENTS) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = timeoutMs - elapsed;

      if (remaining <= 0) {
        if (!timedOutRef.current) {
          timedOutRef.current = true;
          setShowWarning(false);
          onTimeoutRef.current();
        }
        return;
      }

      if (remaining <= warningBeforeMs) {
        setShowWarning(true);
        setRemainingSeconds(Math.max(1, Math.ceil(remaining / 1000)));
      } else {
        setShowWarning((prev) => (prev ? false : prev));
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      for (const evt of ACTIVITY_EVENTS) {
        window.removeEventListener(evt, recordActivity);
      }
    };
  }, [enabled, timeoutMs, warningBeforeMs]);

  return { showWarning, remainingSeconds, extendSession };
}
