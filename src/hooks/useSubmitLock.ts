"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Synchronous double-submit guard paired with React state and bfcache recovery.
 *
 * - `acquire()` flips a ref synchronously so a second click in the same frame
 *   cannot fire another request before React re-renders the disabled button.
 * - A back/forward-cache restore (`pageshow` with `event.persisted === true`,
 *   such as pressing Back from Stripe Checkout) releases the lock automatically
 *   so the button never stays stuck in a loading state.
 */
export function useSubmitLock() {
  const lockedRef = useRef(false);
  const lockIdRef = useRef(0);
  const [submitting, setSubmitting] = useState(false);

  const acquire = useCallback((): number | null => {
    if (lockedRef.current) return null;
    lockedRef.current = true;
    const token = ++lockIdRef.current;
    setSubmitting(true);
    return token;
  }, []);

  const release = useCallback((token?: number): void => {
    if (token !== undefined && token !== lockIdRef.current) return;
    lockIdRef.current += 1;
    lockedRef.current = false;
    setSubmitting(false);
  }, []);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      release();
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [release]);

  return { submitting, acquire, release };
}
