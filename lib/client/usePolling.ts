"use client";

import { useEffect, useRef } from "react";

type PollingOptions = {
  /** Run immediately when the hook starts. Existing pages usually do their own first load, so default stays false. */
  leading?: boolean;
  /** Polling hidden tabs wastes bandwidth at scale. Enable only for critical flows. */
  runWhenHidden?: boolean;
};

export function usePolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  enabled = true,
  options: PollingOptions = {}
) {
  const callbackRef = useRef(callback);
  const inFlightRef = useRef(false);
  const timeoutRef = useRef<number | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    let disposed = false;

    const clearExistingTimeout = () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };

    const schedule = () => {
      clearExistingTimeout();
      if (disposed) return;
      timeoutRef.current = window.setTimeout(run, intervalMs);
    };

    const run = async () => {
      if (disposed) return;
      if (!optionsRef.current.runWhenHidden && typeof document !== "undefined" && document.visibilityState === "hidden") {
        schedule();
        return;
      }
      if (inFlightRef.current) {
        schedule();
        return;
      }

      inFlightRef.current = true;
      try {
        await callbackRef.current();
      } catch {
        // Callers that need visible errors should catch inside the callback.
      } finally {
        inFlightRef.current = false;
        schedule();
      }
    };

    const onVisibilityChange = () => {
      if (!disposed && document.visibilityState === "visible") run();
    };

    if (options.leading) run();
    else schedule();

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearExistingTimeout();
    };
  }, [enabled, intervalMs, options.leading, options.runWhenHidden]);
}
