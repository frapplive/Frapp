import { FOUNDING_CHAPTER_COUNT } from "@repo/validation";
import { ShareButton } from "./share-button";
import { SiteFooter } from "./site-footer";
import { WaitlistForm } from "./waitlist-form";
import { WashField } from "./wash-field";

/**
 * "Be a founding chapter." over the wash, the form and the share button, then
 * the footer. A page that already states the founding offer passes
 * `offer={false}`, so the offer is said once per page.
 */
export function ClosingBand({ offer = true }: { offer?: boolean }) {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <WashField fade="in" />
      <div className="wrap inner">
        <h2 className="d" id="closing-title">
          Be a founding chapter.
        </h2>
        {offer ? (
          <p className="clo">
            The first {FOUNDING_CHAPTER_COUNT} chapters on Frapp get their first semester free.
          </p>
        ) : null}
        <div className="acts">
          <WaitlistForm surface="cta-band" />
          <ShareButton surface="cta-band" tall />
        </div>
        <div className="foot-wrap">
          <SiteFooter />
        </div>
      </div>
    </section>
  );
}

/** The footer alone, for pages that end without the closing band. */
export function FooterOnly() {
  return (
    <div className="wrap foot-only">
      <SiteFooter />
    </div>
  );
}
