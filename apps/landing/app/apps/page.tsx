import type { Metadata } from "next";
import { DesktopDevice, PhoneDevice, WebDevice } from "../../components/site/devices";
import { SiteShell } from "../../components/site/site-shell";
import { WaitlistForm } from "../../components/site/waitlist-form";
import { routeMetadata } from "../../lib/route-metadata";
import { PLATFORMS } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Apps · Frapp",
  description: "Frapp on iPhone, Android, Mac, Windows and the web. The same chapter on all of them.",
  path: "/apps",
});

function Glow({ style }: { style: React.CSSProperties }) {
  return <span className="g" style={style} aria-hidden="true" />;
}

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
          <Glow style={{ width: 760, height: 760, left: -220, top: -340, background: "#4b3b86", opacity: 0.85 }} />
          <Glow style={{ width: 520, height: 520, left: 420, bottom: -340, background: "#8f4e3d", opacity: 0.55 }} />
          <Glow style={{ width: 620, height: 620, right: -220, top: -200, background: "#23636e", opacity: 0.8 }} />
          <div className="apps-devices" aria-hidden="true">
            <div style={{ width: 174 }}>
              <PhoneDevice />
            </div>
            <div style={{ width: 540 }}>
              <DesktopDevice />
            </div>
            <div style={{ width: 400 }}>
              <WebDevice />
            </div>
          </div>
        </div>
        <div className="devpair only-narrow" aria-hidden="true">
          <div className="dk">
            <DesktopDevice />
          </div>
          <div className="pk">
            <PhoneDevice />
          </div>
        </div>
        <ul className="pl5" aria-label="Platforms">
          {PLATFORMS.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </SiteShell>
  );
}
