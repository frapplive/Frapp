import type { Metadata } from "next";
import { AppsGlows, DevicePair, DeviceStage } from "../../components/site/devices";
import { AndroidCredit, PLATFORM_ICONS } from "../../components/site/platform-icons";
import { SiteShell } from "../../components/site/site-shell";
import { WaitlistForm } from "../../components/site/waitlist-form";
import { routeMetadata } from "../../lib/route-metadata";
import { PLATFORMS } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Frapp apps for iPhone, Android, Mac, Windows and the web",
  description:
    "Frapp, the chapter app for fraternities and sororities, on iPhone, Android, Mac, Windows and the web. The same chapter on all of them.",
  path: "/apps",
});

/**
 * The Apps page, from the canvas's `Download` board: every platform drawn,
 * no download buttons until the stores open (Paul, 2026-12-02).
 */
export default function AppsPage() {
  return (
    <SiteShell>
      <section className="wrap page-head" aria-labelledby="apps-title">
        <div className="eyebrow">Apps</div>
        <h1 className="d" id="apps-title">
          Phone, computer and web.
        </h1>
        <p className="page-lead">The same chapter on all of them. Sign in once and it is all there.</p>
        <div className="feature-join">
          <WaitlistForm surface="hero" />
        </div>
      </section>

      <section className="wrap apps-show">
        <div className="pn apps-pn only-wide">
          <AppsGlows />
          <DeviceStage />
        </div>
        <div className="only-narrow">
          <DevicePair />
        </div>
        <ul className="pl5" aria-label="Platforms">
          {PLATFORMS.map((p) => {
            const Icon = PLATFORM_ICONS[p];
            return (
              <li key={p}>
                <Icon size={26} />
                {p}
              </li>
            );
          })}
        </ul>
        <AndroidCredit />
      </section>
    </SiteShell>
  );
}
