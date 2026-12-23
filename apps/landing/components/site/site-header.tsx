"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";
import { FEATURES, ROUTES } from "../../lib/site";
import { Crest } from "./crest";
import { Glyph } from "./glyph";
import { RecordedLink } from "./recorded-link";
import styles from "./site-header.module.css";
import { StartLink } from "./start-link";

const PAGES = [
  { name: "Pricing", href: ROUTES.pricing, cta: "see-pricing" },
  { name: "Compare", href: ROUTES.compare, cta: "see-compare" },
] as const;

/** True once the page has moved, when the bar turns to glass over it. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 40);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return scrolled;
}

/**
 * One of the nav's lists of links. It is a `details`, so it opens without
 * script; a click elsewhere, Escape or following a link closes it.
 */
function NavMenu({
  label,
  className,
  cta,
  children,
}: {
  label: string;
  className?: string;
  cta: LandingCta;
  children: React.ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        el.querySelector("summary")?.focus();
      } else if (
        el.contains(event.target as Node) &&
        !(event.target as Element).closest("a")
      ) {
        return;
      }
      el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details
      ref={menu}
      className={`${styles.menu} ${className}`}
      onToggle={(event) => {
        if (event.currentTarget.open) captureLandingCta(cta, "header");
      }}
    >
      <summary>{label}</summary>
      <div className={styles.list}>{children}</div>
    </details>
  );
}

/**
 * The site's nav, on every page. `mark` sits beside the name: Home puts the
 * little building there that shows which room you have scrolled to.
 */
export function SiteHeader({
  loginUrl,
  startUrl,
  mark,
}: {
  loginUrl: string;
  startUrl: string;
  mark?: React.ReactNode;
}) {
  const pathname = usePathname();
  const scrolled = useScrolled();
  const current = (href: string) => (pathname === href ? "page" : undefined);
  const features = FEATURES.map((f) => (
    <Link key={f.href} href={f.href} aria-current={current(f.href)}>
      <Glyph name={f.glyph} />
      {f.name}
    </Link>
  ));
  const signIn = (className?: string) => (
    <RecordedLink
      className={className}
      href={loginUrl}
      cta="log-in"
      surface="header"
    >
      Sign in
    </RecordedLink>
  );
  const pages = (className?: string) =>
    PAGES.map((page) => (
      <RecordedLink
        key={page.href}
        className={className}
        href={page.href}
        aria-current={current(page.href)}
        cta={page.cta}
        surface="header"
      >
        {page.name}
      </RecordedLink>
    ));

  return (
    <header className={styles.top} data-scrolled={scrolled || undefined}>
      <nav className={styles.bar} aria-label="Site">
        <Link className={styles.brand} href={ROUTES.home}>
          <Crest width={22} height={26} />
          Frapp
        </Link>
        {mark}
        <span className={styles.spacer} />
        <NavMenu
          label="Features"
          className={styles.features}
          cta="open-features"
        >
          {features}
        </NavMenu>
        {pages(styles.link)}
        {signIn(styles.link)}
        <NavMenu label="Menu" className={styles.more} cta="open-menu">
          {features}
          <hr />
          {pages()}
          {signIn()}
        </NavMenu>
        <StartLink href={startUrl} surface="header" small>
          <span>
            Set up<span className={styles.startRest}> your chapter</span>
          </span>
        </StartLink>
      </nav>
    </header>
  );
}
