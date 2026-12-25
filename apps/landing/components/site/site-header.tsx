"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCta } from "../../lib/posthog/events";
import { FEATURES, ROUTES } from "../../lib/site";
import { Crest } from "./crest";
import { Glyph } from "./glyph";
import { PageLink, RecordedLink } from "./recorded-link";
import styles from "./site-header.module.css";
import { StartLink, type Starts } from "./start-link";

const PAGES = [
  { name: "Pricing", href: ROUTES.pricing, cta: "see-pricing" },
  { name: "Councils", href: ROUTES.councils, cta: "see-councils" },
  { name: "Compare", href: ROUTES.compare, cta: "see-compare" },
] as const;

/** How far under the nav the page's ending may come before the nav steps aside. */
const CLEAR_OF_END = 16;

/**
 * Where the nav stands. At the "top" of a page it is bare, "over" the page it
 * is glass, and at the page's "end" it steps aside (Paul, 2026-12-09: it
 * covered the closing form near the footer). The end is the first thing marked
 * `data-nav-end`: Home's sign, the form that starts a chapter, or the footer.
 * What follows carries what the nav does, and somebody on one of its links by
 * keyboard keeps it.
 */
function useNavPlace(header: React.RefObject<HTMLElement | null>) {
  const [place, setPlace] = useState<"top" | "over" | "end">("top");
  useEffect(() => {
    const read = () => {
      const el = header.current;
      if (!el) return;
      const end = document
        .querySelector("[data-nav-end]")
        ?.getBoundingClientRect().top;
      const atEnd =
        end !== undefined &&
        end < el.offsetHeight + CLEAR_OF_END &&
        !el.querySelector(":focus-visible, details[open]");
      setPlace(window.scrollY <= 40 ? "top" : atEnd ? "end" : "over");
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    document.addEventListener("focusin", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
      document.removeEventListener("focusin", read);
    };
  }, [header]);
  return place;
}

/**
 * One of the nav's lists of links. It is a `details`, so it opens without
 * script; a press elsewhere, Escape or following a link closes it.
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
    // `pointerdown`, because iPhone Safari sends the document no click for a
    // tap on plain text or the background.
    const pressedElsewhere = (event: PointerEvent) => {
      const el = menu.current;
      if (el?.open && !el.contains(event.target as Node)) el.open = false;
    };
    const escaped = (event: KeyboardEvent) => {
      const el = menu.current;
      if (!el?.open || event.key !== "Escape") return;
      el.querySelector("summary")?.focus();
      el.open = false;
    };
    document.addEventListener("pointerdown", pressedElsewhere);
    document.addEventListener("keydown", escaped);
    return () => {
      document.removeEventListener("pointerdown", pressedElsewhere);
      document.removeEventListener("keydown", escaped);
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
      <div
        className={styles.list}
        onClick={(event) => {
          if (menu.current && (event.target as Element).closest("a"))
            menu.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

/**
 * The site's nav, on every page. `mark` sits beside the name: Home puts the
 * little building there that shows which room you have scrolled to.
 */
export function SiteHeader({
  loginUrl,
  starts,
  startUrl,
  mark,
}: {
  loginUrl: string;
  starts: Starts;
  startUrl: string;
  mark?: React.ReactNode;
}) {
  const pathname = usePathname();
  const header = useRef<HTMLElement>(null);
  const place = useNavPlace(header);
  const current = (href: string) => (pathname === href ? "page" : undefined);
  const features = FEATURES.map((f) => (
    <PageLink
      key={f.href}
      href={f.href}
      surface="header"
      aria-current={current(f.href)}
    >
      <Glyph name={f.glyph} />
      {f.name}
    </PageLink>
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
    <header ref={header} className={styles.top} data-place={place}>
      <nav className={styles.bar} aria-label="Site">
        <RecordedLink
          className={styles.brand}
          href={ROUTES.home}
          cta="go-home"
          surface="header"
        >
          <Crest width={22} height={26} />
          Frapp
        </RecordedLink>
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
        <StartLink
          starts={starts}
          href={startUrl}
          surface="header"
          small
          restClassName={styles.startRest}
        />
      </nav>
    </header>
  );
}
