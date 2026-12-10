import Link from "next/link";
import { FEATURES, PLATFORMS, ROUTES, TAGLINE } from "../../lib/site";
import { Crest } from "./crest";

const FRAPP_LINKS = [
  { name: "About", href: ROUTES.about },
  { name: "Chapters", href: ROUTES.chapters },
  { name: "What's new", href: ROUTES.changelog },
  { name: "Compare", href: ROUTES.compare },
  { name: "Support", href: ROUTES.support },
];

const LEGAL_LINKS = [
  { name: "Privacy", href: ROUTES.privacy },
  { name: "Terms", href: ROUTES.terms },
  { name: "FERPA", href: ROUTES.ferpa },
];

function Column({ title, links }: { title: string; links: { name: string; href: string }[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul>
        {links.map((l) => (
          <li key={l.name}>
            <Link href={l.href}>{l.name}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The glass footer card and the faint word under it. */
export function SiteFooter() {
  return (
    <>
      <footer className="foot">
        <div className="cols">
          <div className="brandcol">
            <Link className="brand" href={ROUTES.home}>
              <Crest width={20} height={24} />
              Frapp
            </Link>
            <p className="tag">{TAGLINE}</p>
          </div>
          <Column title="Features" links={FEATURES.map((f) => ({ name: f.name, href: f.href }))} />
          <Column title="Apps" links={PLATFORMS.map((p) => ({ name: p, href: ROUTES.apps }))} />
          <Column title="Frapp" links={FRAPP_LINKS} />
          <Column title="Legal" links={LEGAL_LINKS} />
        </div>
        <div className="base">
          <span>© 2026 Frapp</span>
          <span>Made by people who run a chapter.</span>
        </div>
      </footer>
      <div className="word" aria-hidden="true">
        Frapp
      </div>
    </>
  );
}
