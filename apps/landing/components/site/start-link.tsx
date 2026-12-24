import type { LandingCta, LandingCtaSurface } from "../../lib/posthog/events";
import styles from "./button.module.css";
import { RecordedLink } from "./recorded-link";

/** The site's main button: it opens the web app where a chapter is started. */
export function StartLink({
  href,
  surface,
  small = false,
  children = "Set up your chapter",
}: {
  /** `landingAuthUrls().startUrl`, read on the server. */
  href: string;
  surface: LandingCtaSurface;
  small?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <RecordedLink
      className={small ? `${styles.button} ${styles.small}` : styles.button}
      href={href}
      cta="start-chapter"
      surface={surface}
    >
      {children}
    </RecordedLink>
  );
}

/** The quieter button beside it, to another part of the site. */
export function OutlinedLink({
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
