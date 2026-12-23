import { AskScene } from "../scenes/ask-scene";
import { ChannelsPanelScene, ChannelsScene } from "../scenes/chat-scene";
import { DocumentsScene } from "../scenes/documents-scene";
import { EventsScene } from "../scenes/events-scene";
import { MinutesSceneNarrow, MinutesScenePanel } from "../scenes/minutes-scene";
import { TasksScene } from "../scenes/tasks-scene";
import { Crest } from "../site/crest";
import { PageLink } from "../site/recorded-link";
import { SiteShell } from "../site/site-shell";
import { StartLink } from "../site/start-link";
import { landingAuthUrls } from "../../lib/auth-urls";
import { FEATURES } from "../../lib/site";
import { FRAPP_CARDS } from "./frapp-cards";
import { FEATURE_PAGES, type FeatureKey } from "./feature-pages";

type Glow = { size: number; color: string; opacity: number } & Partial<
  Record<"left" | "right" | "top" | "bottom", number>
>;

/** The light behind each scene, as the canvas placed it on the 1280 panel. */
const GLOWS: Record<FeatureKey, Glow[]> = {
  chat: [
    { size: 760, left: -200, top: -340, color: "#4b3b86", opacity: 0.9 },
    { size: 520, right: -140, bottom: -280, color: "#6a4fc2", opacity: 0.45 },
  ],
  events: [
    { size: 700, left: -220, top: -320, color: "#4b3b86", opacity: 0.8 },
    { size: 620, right: -200, bottom: -340, color: "#23636e", opacity: 0.8 },
  ],
  tasks: [
    { size: 640, left: 320, top: -380, color: "#4b3b86", opacity: 0.8 },
    { size: 560, right: -220, bottom: -300, color: "#23636e", opacity: 0.7 },
    { size: 480, left: -200, bottom: -280, color: "#8f4e3d", opacity: 0.5 },
  ],
  minutes: [
    { size: 680, right: -200, top: -320, color: "#4b3b86", opacity: 0.75 },
    { size: 560, left: -160, bottom: -320, color: "#8f4e3d", opacity: 0.45 },
  ],
  documents: [
    { size: 700, left: -240, bottom: -380, color: "#23636e", opacity: 0.75 },
    { size: 620, right: -200, top: -340, color: "#4b3b86", opacity: 0.8 },
  ],
  ask: [
    { size: 700, left: -240, top: -340, color: "#4b3b86", opacity: 0.8 },
    { size: 520, right: -160, top: -200, color: "#6b5619", opacity: 0.5 },
  ],
};

function Glows({ feature, scale }: { feature: FeatureKey; scale: number }) {
  return GLOWS[feature].map(({ size, color, opacity, ...at }, i) => {
    const place = Object.fromEntries(
      Object.entries(at).map(([k, v]) => [k, v * scale]),
    );
    return (
      <span
        key={i}
        className="g"
        aria-hidden="true"
        style={{
          width: size * scale,
          height: size * scale,
          background: color,
          opacity,
          ...place,
        }}
      />
    );
  });
}

function WideScene({ feature }: { feature: FeatureKey }) {
  switch (feature) {
    case "chat":
      return <ChannelsPanelScene />;
    case "events":
      return <EventsScene />;
    case "tasks":
      return <TasksScene tall />;
    case "minutes":
      return <MinutesScenePanel />;
    case "documents":
      return <DocumentsScene />;
    case "ask":
      return <AskScene tall />;
  }
}

function NarrowScene({ feature }: { feature: FeatureKey }) {
  switch (feature) {
    case "chat":
      return <ChannelsScene />;
    case "events":
      return <EventsScene narrow />;
    case "tasks":
      return <TasksScene narrow />;
    case "minutes":
      return <MinutesSceneNarrow />;
    case "documents":
      return <DocumentsScene narrow />;
    case "ask":
      return <AskScene narrow />;
  }
}

/**
 * One feature page: the feature's line and the main button, its scene, and what
 * Frapp Intelligence does there, with the cards to show it.
 */
export function FeaturePage({ feature }: { feature: FeatureKey }) {
  const copy = FEATURE_PAGES[feature];
  const cards = FRAPP_CARDS[feature];
  return (
    <SiteShell>
      <section className="wrap feature-hero" aria-labelledby="feature-title">
        <nav className="feat" aria-label="Features">
          {FEATURES.map((f) => (
            <PageLink
              key={f.href}
              href={f.href}
              surface="page"
              aria-current={f.href === copy.path ? "page" : undefined}
            >
              {f.name}
            </PageLink>
          ))}
        </nav>
        <h1 className="d" id="feature-title">
          {copy.line}
        </h1>
        <p className="feature-sub">{copy.sub}</p>
        <div className="feature-join">
          <StartLink href={landingAuthUrls().startUrl} surface="hero" />
        </div>
      </section>

      <section
        className="wrap feature-scene only-wide"
        aria-label={`${copy.name}, shown`}
      >
        <div className="pn z9">
          <Glows feature={feature} scale={1} />
          <WideScene feature={feature} />
        </div>
      </section>
      <section
        className="sec2 feature-scene only-narrow"
        aria-label={`${copy.name}, shown`}
      >
        <div className="pp">
          <Glows feature={feature} scale={0.5} />
          <NarrowScene feature={feature} />
        </div>
      </section>

      <section className="wrap feature-ai" aria-labelledby="feature-ai-title">
        <div className="fh" style={{ fontSize: 15 }}>
          <Crest />
          <span>Frapp Intelligence in {copy.name}</span>
        </div>
        <h2 className="d" id="feature-ai-title">
          {copy.aiLine}
        </h2>
        <div className="led sm lwk">
          <div>
            <h3>You</h3>
            <p>{copy.you}</p>
          </div>
          <div>
            <h3>
              <Crest />
              Frapp
            </h3>
            <p>{copy.frapp}</p>
          </div>
        </div>
        <div className={cards.length === 2 ? "fig two" : "fig"}>{cards}</div>
      </section>
    </SiteShell>
  );
}
