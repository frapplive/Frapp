"use client";

import { useEffect, useRef } from "react";
import { PageLink } from "../site/recorded-link";
import { COMPARE_PAGES, type Other } from "./pages";
import styles from "./switch.module.css";
import { startSwitching, useSwitched } from "./switched";

/** The way from one Compare page to the other. The keyboard stays on it, on the page it went to. */
export function Switch({ here }: { here: Other }) {
  const current = useRef<HTMLAnchorElement>(null);
  const switched = useSwitched();
  useEffect(() => {
    if (switched) current.current?.focus({ preventScroll: true });
  }, [switched]);
  return (
    <nav className={styles.switch} aria-label="Compare with">
      {Object.entries(COMPARE_PAGES).map(([other, { name, href }]) => (
        <PageLink
          key={other}
          ref={other === here ? current : undefined}
          href={href}
          surface="hero"
          scroll={false}
          aria-current={other === here ? "page" : undefined}
          onNavigate={startSwitching}
        >
          {name}
        </PageLink>
      ))}
    </nav>
  );
}
