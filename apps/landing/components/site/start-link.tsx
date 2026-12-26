import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";
import { ROUTES } from "../../lib/site";
import styles from "./button.module.css";
import { PageLink, RecordedLink } from "./recorded-link";

/** What a page's main button starts. On a phone the nav has room for the first words only. */
const STARTS = {
  chapter: { cta: "start-chapter", words: "Set up", rest: " your chapter" },
  council: { cta: "start-council", words: "Start", rest: " a council" },
} as const satisfies Record<
  string,
  { cta: LandingCta; words: string; rest: string }
>;
export type Starts = keyof typeof STARTS;

/** The site's main button: it opens the web app where a chapter, or a council, is started. */
export function StartLink({
  starts = "chapter",
  href,
  surface,
  small = false,
  restClassName,
}: {
  starts?: Starts;
  /** From `landingAuthUrls()`, read on the server. */
  href: string;
  surface: LandingCtaSurface;
  small?: boolean;
  restClassName?: string;
}) {
  const { cta, words, rest } = STARTS[starts];
  return (
    <RecordedLink
      className={small ? `${styles.button} ${styles.small}` : styles.button}
      href={href}
      cta={cta}
      surface={surface}
    >
      <span>
        {words}
        <span className={restClassName}>{rest}</span>
      </span>
    </RecordedLink>
  );
}

/** The quieter button beside it, to another part of the site. */
function OutlinedLink({
  href,
  cta,
  surface,
  children,
}: {
  href: string;
  cta: LandingCta;
  surface: LandingCtaSurface;
  children: React.ReactNode;
}) {
  return (
    <RecordedLink
      className={`${styles.button} ${styles.outlined}`}
      href={href}
      cta={cta}
      surface={surface}
    >
      {children}
    </RecordedLink>
  );
}

/** The outlined button to a page of this site, further down one. */
export function OutlinedPageLink({
  href,
  surface,
  children,
}: {
  href: string;
  surface: LandingCtaSurface;
  children: React.ReactNode;
}) {
  return (
    <PageLink
      className={`${styles.button} ${styles.outlined}`}
      href={href}
      surface={surface}
    >
      {children}
    </PageLink>
  );
}

/** A page's first two buttons: start a chapter, or see what it costs. */
export function HeroButtons({ startUrl }: { startUrl: string }) {
  return (
    <>
      <StartLink href={startUrl} surface="hero" />
      <OutlinedLink href={ROUTES.pricing} cta="see-pricing" surface="hero">
        See pricing
      </OutlinedLink>
    </>
  );
}
