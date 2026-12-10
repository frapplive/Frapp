"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { FEATURES, ROUTES } from "../../lib/site";
import { Crest } from "./crest";
import { Glyph } from "./glyph";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * True once the page's ending (the closing band's form, or the footer on a
 * page without one) has scrolled up to the nav. The nav then steps aside:
 * the form is the same action as its Join button, and the footer carries
 * the same links, so nothing is lost and nothing sits under the pill
 * (Paul, 2026-12-09: the pill covered the closing form near the footer).
 */
function useAtEnd(own: React.RefObject<HTMLElement | null>) {
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    // The nav's bottom while it shows. Hiding lifts it 14px, so the test
    // keeps using this resting value rather than the lifted one, or the
    // nav would flicker at the line.
    let rest = 0;
    let away = false;
    const check = () => {
      const el = own.current;
      const end =
        document.querySelector(".closing .acts") ?? document.querySelector(".foot");
      if (!el || !end) return;
      if (!away) rest = el.getBoundingClientRect().bottom;
      // Never hide the nav out from under focus: a keyboard or screen
      // reader user on one of its links keeps it until they move on.
      const wrap = el.parentElement ?? el;
      away =
        end.getBoundingClientRect().top < rest + 16 && !wrap.contains(document.activeElement);
      setAtEnd(away);
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", check);
    return () => {
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", check);
    };
  }, [own]);
  return atEnd;
}

const SECONDARY = [
  { name: "Chapters", href: ROUTES.chapters },
  { name: "Apps", href: ROUTES.apps },
  { name: "About", href: ROUTES.about },
] as const;

/**
 * The site's nav. Wide: a bar across the top that, once the page scrolls,
 * docks into a floating glass pill and shows "Join the waitlist". Narrow: a
 * pill with the mark, Join and a Menu sheet.
 */
export function SiteNav({
  loginUrl,
  barWidth = 1280,
}: {
  loginUrl: string;
  /** The open bar's width at 1440, matched to the page's own column. */
  barWidth?: number;
}) {
  const pathname = usePathname();
  const current = (href: string) => (pathname === href ? "page" : undefined);
  return (
    <>
      <WideNav loginUrl={loginUrl} barWidth={barWidth} current={current} />
      <NarrowNav loginUrl={loginUrl} current={current} pathname={pathname} />
    </>
  );
}

type Current = (href: string) => "page" | undefined;

function WideNav({
  loginUrl,
  barWidth,
  current,
}: {
  loginUrl: string;
  barWidth: number;
  current: Current;
}) {
  const nav = useRef<HTMLElement>(null);
  const [docked, setDocked] = useState(false);
  const atEnd = useAtEnd(nav);

  // The docked pill animates to its own content width, so that width is
  // measured once with transitions off and kept as `--navw`.
  useIsoLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const size = () => {
      const was = el.classList.contains("docked");
      el.classList.add("sizing", "docked");
      el.style.setProperty("--navw", "max-content");
      const w = el.offsetWidth;
      el.style.setProperty("--navw", `${w + 2}px`);
      el.classList.toggle("docked", was);
      void el.offsetWidth;
      el.classList.remove("sizing");
    };
    const dock = () => setDocked((window.scrollY || 0) > 40);
    size();
    dock();
    void document.fonts?.ready.then(size);
    window.addEventListener("scroll", dock, { passive: true });
    window.addEventListener("resize", size);
    return () => {
      window.removeEventListener("scroll", dock);
      window.removeEventListener("resize", size);
    };
  }, []);

  return (
    <div className={atEnd ? "navrow only-wide away" : "navrow only-wide"}>
      <nav
        ref={nav}
        className={docked ? "nav docked" : "nav"}
        aria-label="Site"
        style={{ "--barw": `${barWidth}px` } as React.CSSProperties}
      >
        <Link className="mark" href={ROUTES.home}>
          <Crest width={17} height={20} />
          Frapp
        </Link>
        <span className="has">
          <Link href={FEATURES[0]!.href} aria-haspopup="true">
            Features
          </Link>
          <div className="panel">
            <div className="grid">
              {FEATURES.map((f) => (
                <Link key={f.href} href={f.href} aria-current={current(f.href)}>
                  <span className="tile">
                    <Glyph name={f.glyph} />
                  </span>
                  {f.name}
                </Link>
              ))}
            </div>
          </div>
        </span>
        {SECONDARY.map((l) => (
          <Link key={l.href} href={l.href} aria-current={current(l.href)}>
            {l.name}
          </Link>
        ))}
        <a href={loginUrl} onClick={() => captureLandingCta("log-in", "header")}>
          Sign in
        </a>
        <Link
          className="start"
          href={ROUTES.chapters}
          tabIndex={docked ? undefined : -1}
          aria-hidden={docked ? undefined : true}
          onClick={() => captureLandingCta("join-waitlist", "header")}
        >
          Join the waitlist
        </Link>
      </nav>
    </div>
  );
}

function NarrowNav({
  loginUrl,
  current,
  pathname,
}: {
  loginUrl: string;
  current: Current;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const glass = useRef<HTMLElement>(null);
  const atEnd = useAtEnd(glass) && !open;
  // A link in the sheet navigates; the sheet closes with the page change
  // (state adjusted during render, React's pattern for a changed prop).
  const [openedOn, setOpenedOn] = useState(pathname);
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }

  return (
    <div className={atEnd ? "bar only-narrow away" : "bar only-narrow"}>
      <nav ref={glass} className="glass" aria-label="Site">
        <Link className="mark" href={ROUTES.home}>
          <Crest />
          Frapp
        </Link>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
          <Link
            className="join"
            href={ROUTES.chapters}
            onClick={() => captureLandingCta("join-waitlist", "header")}
          >
            Join
          </Link>
          <button
            type="button"
            className="menu"
            aria-expanded={open}
            aria-controls="site-sheet"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Close" : "Menu"}
          </button>
        </span>
      </nav>
      <div className="sheet" id="site-sheet" hidden={!open}>
        {FEATURES.map((f) => (
          <Link key={f.href} href={f.href} aria-current={current(f.href)}>
            {f.name}
          </Link>
        ))}
        <hr />
        {SECONDARY.map((l) => (
          <Link key={l.href} className="sm" href={l.href} aria-current={current(l.href)}>
            {l.name}
          </Link>
        ))}
        <a className="sm" href={loginUrl} onClick={() => captureLandingCta("log-in", "header")}>
          Sign in
        </a>
      </div>
    </div>
  );
}
