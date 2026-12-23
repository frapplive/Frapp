import type { Metadata } from "next";
import { ShareButton } from "../../components/site/share-button";
import { SiteShell } from "../../components/site/site-shell";
import { StartLink } from "../../components/site/start-link";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { PRICE_HEADING, PRICE_LINE } from "../../lib/site";
import { Glow } from "../../components/site/glow";

export const metadata: Metadata = routeMetadata({
  title: "Fraternity and sorority chapters on Frapp",
  description: `Bring your fraternity or sorority chapter to Frapp. ${PRICE_LINE}.`,
  path: "/chapters",
});

/*
 * The chapters on Frapp. Only real chapters are listed: the canvas's
 * example rows were placeholders for the layout and never ship.
 */
const CHAPTERS = [
  {
    name: "Our chapter",
    school: "Rensselaer Polytechnic Institute",
    members: 13,
    since: "2026",
  },
];

/** The Chapters page, from the canvas's `Chapters` board. */
export default function ChaptersPage() {
  return (
    <SiteShell ending="closing-no-offer">
      <section className="wrap page-head" aria-labelledby="chapters-title">
        <div className="eyebrow">Chapters</div>
        <h1 className="d" id="chapters-title">
          Chapters on Frapp.
        </h1>
        <p className="page-lead">
          Each one runs its meetings, its tasks and its chat in one place.
        </p>
      </section>

      <section className="wrap chapters-first">
        <div className="pop">
          <Glow
            style={{
              width: 760,
              height: 760,
              left: -220,
              top: -360,
              background: "#4b3b86",
              opacity: 0.9,
            }}
          />
          <Glow
            style={{
              width: 560,
              height: 560,
              left: 420,
              bottom: -380,
              background: "#8f4e3d",
              opacity: 0.6,
            }}
          />
          <Glow
            style={{
              width: 640,
              height: 640,
              right: -220,
              top: -220,
              background: "#23636e",
              opacity: 0.85,
            }}
          />
          <div className="pop-text">
            <h2 className="d">Where Frapp started.</h2>
            <p>
              Our own chapter at Rensselaer Polytechnic Institute, in Troy, New
              York. It runs on Frapp every day.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap chapters-list" aria-label="Chapters on Frapp">
        <div className="cr2 hd2" aria-hidden="true">
          <span>Chapter</span>
          <span>School</span>
          <span>Members</span>
          <span>On Frapp since</span>
        </div>
        <ul className="cr2-list">
          {CHAPTERS.map((c) => (
            <li key={c.name} className="cr2">
              <span className="cn">{c.name}</span>
              <span className="cs">{c.school}</span>
              <span className="cm">
                {c.members}
                <span className="only-narrow"> members</span>
              </span>
              <span className="cd">
                <span className="only-narrow">On Frapp since </span>
                {c.since}
              </span>
            </li>
          ))}
        </ul>
        <div className="yours">
          <div className="d">Your chapter goes here.</div>
          <StartLink href={landingAuthUrls().startUrl} surface="page" />
        </div>
      </section>

      <section className="wrap chapters-early" aria-labelledby="early-title">
        <h2 className="d" id="early-title">
          Get your chapter on early, and bring another one with you.
        </h2>
        <div className="early">
          <div className="pop">
            <Glow
              style={{
                width: 620,
                height: 620,
                left: -220,
                top: -300,
                background: "#4b3b86",
                opacity: 0.95,
              }}
            />
            <Glow
              style={{
                width: 420,
                height: 420,
                right: -160,
                bottom: -220,
                background: "#8f4e3d",
                opacity: 0.6,
              }}
            />
            <div className="early-top">
              <span className="tg">Founding chapters</span>
              <h3 className="d">{PRICE_HEADING}.</h3>
            </div>
            <div className="ob early-list">
              <div className="li">
                <div>
                  <div className="h">New features first</div>
                  <div className="s">
                    Founding chapters get new features before other chapters.
                  </div>
                </div>
              </div>
              <div className="li">
                <div>
                  <div className="h">A say in what gets built</div>
                  <div className="s">
                    Suggest something, or upvote what other chapters asked for.
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="pop">
            <Glow
              style={{
                width: 620,
                height: 620,
                right: -220,
                top: -300,
                background: "#23636e",
                opacity: 0.95,
              }}
            />
            <Glow
              style={{
                width: 420,
                height: 420,
                left: -160,
                bottom: -220,
                background: "#4b3b86",
                opacity: 0.6,
              }}
            />
            <div className="early-top">
              <span className="tg">Refer a chapter</span>
              <h3 className="d">
                Bring another chapter to Frapp and you both get two free months.
              </h3>
            </div>
            <div className="ob early-list">
              <div className="li">
                <div>
                  <div className="h">Send them Frapp&apos;s link</div>
                  <div className="s">
                    Email team@frapp.live once they&apos;re up and running.
                  </div>
                </div>
                <ShareButton surface="page" to="another-chapter" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
