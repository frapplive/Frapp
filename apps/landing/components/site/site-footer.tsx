import { landingAuthUrls } from "../../lib/auth-urls";
import type { LandingCta } from "../../lib/posthog/events";
import { FEATURES, FOOTER_LINE, PLATFORMS, ROUTES } from "../../lib/site";
import { Crest } from "./crest";
import { PageLink, RecordedLink } from "./recorded-link";
import styles from "./site-footer.module.css";

/** `cta` records a link no page view on this site follows. */
type FooterLink = { name: string; href: string; cta?: LandingCta };

const LEGAL_LINKS: FooterLink[] = [
  { name: "Privacy", href: ROUTES.privacy },
  { name: "Terms", href: ROUTES.terms },
  { name: "FERPA", href: ROUTES.ferpa },
];

function Column({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <nav aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {links.map((l) => (
          <li key={l.name}>
            {l.cta ? (
              <RecordedLink href={l.href} cta={l.cta} surface="footer">
                {l.name}
              </RecordedLink>
            ) : (
              <PageLink href={l.href} surface="footer">
                {l.name}
              </PageLink>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The footer on every page. */
export function SiteFooter() {
  const frappLinks: FooterLink[] = [
    { name: "About", href: ROUTES.about },
    { name: "Chapters", href: ROUTES.chapters },
    { name: "Pricing", href: ROUTES.pricing },
    { name: "Councils", href: ROUTES.councils },
    { name: "What's new", href: ROUTES.changelog },
    { name: "Compare", href: ROUTES.compare },
    {
      name: "Suggestions",
      href: landingAuthUrls().suggestionsUrl,
      cta: "suggest",
    },
    { name: "Support", href: ROUTES.support },
  ];
  return (
    <>
      {/* The role is written out because the last room holds this footer, and
          a footer inside a section is no landmark of its own. */}
      <footer role="contentinfo" className={styles.footer} data-nav-end>
        <div className={styles.columns}>
          <div className={styles.first}>
            <RecordedLink
              className={styles.brand}
              href={ROUTES.home}
              cta="go-home"
              surface="footer"
            >
              <Crest width={20} height={24} />
              Frapp
            </RecordedLink>
            <p className={styles.line}>{FOOTER_LINE}</p>
          </div>
          <Column
            title="Features"
            links={FEATURES.map((f) => ({ name: f.name, href: f.href }))}
          />
          <Column
            title="Apps"
            links={PLATFORMS.map((p) => ({ name: p, href: ROUTES.apps }))}
          />
          <Column title="Frapp" links={frappLinks} />
          <Column title="Legal" links={LEGAL_LINKS} />
        </div>
        <div className={styles.base}>
          <span>© 2026 Frapp</span>
          <span>Made by people who run a chapter.</span>
        </div>
      </footer>
      <div className={styles.word} aria-hidden="true">
        Frapp
      </div>
    </>
  );
}
