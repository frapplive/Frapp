import type { Metadata } from "next";
import Link from "next/link";
import { RecordedLink } from "../../components/site/recorded-link";
import { SiteShell } from "../../components/site/site-shell";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "About · Frapp",
  description:
    "Frapp, the chapter app for fraternities and sororities, is made by people who run a chapter. It started inside our own chapter, and our chapter still gets every change first.",
  path: "/about",
});

const HOW = [
  {
    head: "Every change runs through our chapter.",
    body: "We use every change in our own chapter before it ever goes public.",
  },
  {
    head: "We'd rather save you work than add a feature.",
    body: "We judge a feature by how much it takes off someone's plate, and by how well it fits with everything else in the app.",
  },
];

/** The About page, from the canvas's `About` board. */
export default function AboutPage() {
  return (
    <SiteShell>
      <section className="wrap page-head" aria-labelledby="about-title">
        <div className="eyebrow">About</div>
        <h1 className="d hl" id="about-title" style={{ maxWidth: "13ch" }}>
          <span>We run a chapter too.</span>
        </h1>
        <p className="page-lead">
          Frapp started inside our own chapter at Rensselaer Polytechnic
          Institute in Troy, New York.
        </p>
      </section>

      <section className="wrap sec">
        <div className="pop mission">
          <span
            className="g"
            style={{
              width: 760,
              height: 760,
              left: -200,
              top: -380,
              background: "#4b3b86",
              opacity: 0.9,
            }}
          />
          <span
            className="g"
            style={{
              width: 520,
              height: 520,
              left: 480,
              bottom: -360,
              background: "#8f4e3d",
              opacity: 0.6,
            }}
          />
          <span
            className="g"
            style={{
              width: 620,
              height: 620,
              right: -220,
              top: -240,
              background: "#23636e",
              opacity: 0.8,
            }}
          />
          <div className="mission-text">
            <div className="lab">What we are building toward</div>
            <p className="d">
              Running a chapter should take less work every year.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap sec" aria-labelledby="how-title">
        <h2 className="lab" id="how-title">
          How we build
        </h2>
        <div className="bls">
          {HOW.map((b) => (
            <div key={b.head} className="bl">
              <h3>{b.head}</h3>
              <p>{b.body}</p>
            </div>
          ))}
          <div className="bl">
            <h3>We write down what changed.</h3>
            <p>
              Every release gets a note in plain words.{" "}
              <Link
                className="go"
                href={ROUTES.changelog}
                style={{ marginLeft: 6 }}
              >
                What&apos;s new
              </Link>
            </p>
          </div>
        </div>
      </section>

      <section className="wrap sec center" aria-labelledby="feedback-title">
        <h2 className="d big" id="feedback-title">
          Your feedback is always welcome.
        </h2>
        <p
          className="page-lead"
          style={{ margin: "22px auto 0", maxWidth: "44ch" }}
        >
          We are here to build for you. Tell us what would make your chapter
          easier to run.
        </p>
        <div
          className="mid"
          style={{
            marginTop: 30,
            gap: 22,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <RecordedLink
            className="act"
            href="mailto:team@frapp.live?subject=Feedback%20on%20Frapp"
            cta="send-feedback"
            surface="page"
          >
            Send feedback
          </RecordedLink>
          <Link className="go" href={ROUTES.support}>
            Get support
          </Link>
        </div>
      </section>
    </SiteShell>
  );
}
