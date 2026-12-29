import { useRef } from 'react';

/** Verhindert, dass ein schnelles Doppeltippen dieselbe Buchung zweimal ausführt. */
export function useOnce() {
  const busy = useRef(false);
  return async <T,>(job: () => Promise<T>): Promise<T | undefined> => {
    if (busy.current) return;
    busy.current = true;
    try { return await job(); } finally { busy.current = false; }
  };
}
