import { type ReactNode, useEffect, useState } from "react";

/** ui's loading rule: a wait under 300ms shows no indicator, so a fast load never flashes one. */
const LOADING_DELAY_MS = 300;

/** Renders its children only once the wait has outlasted the delay. */
export function Delayed({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), LOADING_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown ? children : null;
}
