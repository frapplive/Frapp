"use client";

import { useEffect, useState } from "react";

/** Whether the switch is taking them to the other page. */
let switching = false;

export function startSwitching() {
  switching = true;
}

/**
 * Whether the switch brought them here. It's known before the page is first
 * drawn, so nothing it changes is seen the other way first. Going anywhere
 * else instead forgets it.
 */
export function useSwitched(): boolean {
  const [switched] = useState(() => switching);
  useEffect(() => {
    const forget = () => {
      switching = false;
    };
    forget();
    return forget;
  }, []);
  return switched;
}
