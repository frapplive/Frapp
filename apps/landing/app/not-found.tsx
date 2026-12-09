import Link from "next/link";
import { SiteShell } from "../components/site/site-shell";
import { ROUTES } from "../lib/site";

/** A link to a page the site does not have. */
export default function NotFound() {
  return (
    <SiteShell ending="footer">
      <section className="wrap page-head" aria-labelledby="missing-title">
        <h1 className="d" id="missing-title">
          This page is not here.
        </h1>
        <p className="page-lead">The link may be old, or the address may have a typo.</p>
        <p style={{ marginTop: 26 }}>
          <Link className="go" href={ROUTES.home}>
            Frapp
          </Link>
        </p>
      </section>
    </SiteShell>
  );
}
