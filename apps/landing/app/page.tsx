import Link from "next/link";
import { AskScene } from "../components/scenes/ask-scene";
import { ChannelsScene } from "../components/scenes/chat-scene";
import { EventsScene } from "../components/scenes/events-scene";
import { MinutesSceneNarrow, MinutesSceneWide } from "../components/scenes/minutes-scene";
import { TasksScene } from "../components/scenes/tasks-scene";
import { HeroNarrow } from "../components/home/hero-narrow";
import { HeroWide } from "../components/home/hero-wide";
import { WeekSection } from "../components/home/week";
import { DesktopDevice, PhoneDevice, WebDevice } from "../components/site/devices";
import { SiteShell } from "../components/site/site-shell";
import { FeatureList } from "../components/site/feature-list";
import { WashField } from "../components/site/wash-field";
import { ROUTES } from "../lib/site";

/*
 * The home page (#6138), from the approved canvas: `Home` at 1440 and
 * `HomePhone` at 390 (`spec/ui/landing/README.md`). Everything in the scenes
 * is made-up demo data; no name here is a real member.
 */

const CHAT_LEAD =
  "Everything your chapter does in GroupMe, plus the attendance, tasks and minutes it leaves out. The tailgate plans stay out of the way of Sunday's announcement.";

/** A glow behind a scene panel. */
function Glow({ style }: { style: React.CSSProperties }) {
  return <span className="g" style={style} aria-hidden="true" />;
}

function Head({
  label,
  title,
  id,
  children,
}: {
  label: string;
  title: string;
  id: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="lab">{label}</div>
      <h2 className="d" id={id}>
        {title}
      </h2>
      {children}
    </>
  );
}

function ChatSection() {
  return (
    <>
      <section className="wrap only-wide" style={{ padding: "150px 208px 0", textAlign: "center" }} aria-labelledby="chat-w">
        <div className="lab">Chat</div>
        <h2 className="d" id="chat-w" style={{ fontSize: 68, marginTop: 10, lineHeight: 1.04 }}>
          A channel for everything.
        </h2>
        <p className="lead" style={{ margin: "18px auto 0", maxWidth: 780, fontSize: 19, lineHeight: "28px" }}>
          {CHAT_LEAD}
        </p>
        <p style={{ marginTop: 16 }}>
          <Link className="go" href="/chat">
            Chat
          </Link>
        </p>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="chat-n">
        <Head label="Chat" title="A channel for everything." id="chat-n">
          <p>{CHAT_LEAD}</p>
          <Link className="go" href="/chat">
            Chat
          </Link>
        </Head>
        <div className="pp">
          <Glow style={{ width: 380, height: 380, left: -140, top: -180, background: "#4b3b86", opacity: 0.9 }} />
          <Glow style={{ width: 300, height: 300, right: -140, bottom: -160, background: "#6a4fc2", opacity: 0.5 }} />
          <ChannelsScene />
        </div>
      </section>
    </>
  );
}

const PLATFORM_ROWS = ["iPhone and Android", "Mac and Windows", "Web"];

function AppsSection() {
  return (
    <>
      <section className="wrap only-wide" style={{ padding: "150px 80px 0" }} aria-labelledby="apps-w">
        <div className="lab">Apps</div>
        <h2 className="d" id="apps-w" style={{ fontSize: 56, marginTop: 14, whiteSpace: "nowrap" }}>
          On your phone, your computer and the web.
        </h2>
        <div className="dev3">
          <Link href={ROUTES.apps} style={{ width: 250 }}>
            <PhoneDevice />
            <b>{PLATFORM_ROWS[0]}</b>
          </Link>
          <Link href={ROUTES.apps} style={{ width: 540 }}>
            <DesktopDevice />
            <b>{PLATFORM_ROWS[1]}</b>
          </Link>
          <Link href={ROUTES.apps} style={{ width: 400 }}>
            <WebDevice />
            <b>{PLATFORM_ROWS[2]}</b>
          </Link>
        </div>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="apps-n">
        <Head label="Apps" title="On your phone, your computer and the web." id="apps-n" />
        <div className="devpair">
          <div className="dk">
            <DesktopDevice />
          </div>
          <div className="pk">
            <PhoneDevice />
          </div>
        </div>
        <div className="rows">
          {PLATFORM_ROWS.map((r) => (
            <Link key={r} className="li" href={ROUTES.apps}>
              <span className="h">{r}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

function EventsSection() {
  return (
    <>
      <section className="wrap only-wide" style={{ padding: "150px 208px 0" }} aria-labelledby="events-w">
        <div className="split">
          <div>
            <div className="lab">Events</div>
            <h2 className="d h48 nowrap" id="events-w">
              Attendance without the roll call.
            </h2>
          </div>
          <p className="lead side">
            Everyone scans the code at the door, and the chapter sees who is here.{" "}
            <Link className="go" href="/events" style={{ marginLeft: 6 }}>
              Events
            </Link>
          </p>
        </div>
        <div className="pn zm" style={{ marginTop: 24 }}>
          <Glow style={{ width: 700, height: 700, left: -220, top: -320, background: "#4b3b86", opacity: 0.8 }} />
          <Glow style={{ width: 620, height: 620, right: -200, bottom: -340, background: "#23636e", opacity: 0.8 }} />
          <EventsScene />
        </div>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="events-n">
        <Head label="Events" title="Attendance without the roll call." id="events-n">
          <p>Mark a meeting required. Everyone scans the code at the door.</p>
          <Link className="go" href="/events">
            Events
          </Link>
        </Head>
        <div className="pp">
          <Glow style={{ width: 380, height: 380, left: -140, top: -180, background: "#4b3b86", opacity: 0.9 }} />
          <Glow style={{ width: 300, height: 300, right: -140, bottom: -160, background: "#23636e", opacity: 0.8 }} />
          <EventsScene narrow />
        </div>
      </section>
    </>
  );
}

const MINUTES_LEAD =
  "Take notes the way the meeting went. Frapp reads all of it and suggests the few tasks that came out of it.";

function MinutesSection() {
  return (
    <>
      <section className="wrap only-wide" style={{ padding: "170px 80px 0" }} aria-labelledby="minutes-w">
        <MinutesSceneWide>
          <div className="lab">Minutes</div>
          <h2 className="d h48 nowrap" id="minutes-w">
            Notes that turn into tasks.
          </h2>
          <p className="lead" style={{ marginTop: 14, maxWidth: "42ch", fontSize: 17, lineHeight: "26px" }}>
            {MINUTES_LEAD}
          </p>
          <Link className="go" href="/minutes" style={{ marginTop: 10 }}>
            Minutes
          </Link>
        </MinutesSceneWide>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="minutes-n">
        <Head label="Minutes" title="Notes that turn into tasks." id="minutes-n">
          <p>Take notes the way the meeting went. Frapp suggests the few tasks that came out of it.</p>
          <Link className="go" href="/minutes">
            Minutes
          </Link>
        </Head>
        <div className="pp">
          <Glow style={{ width: 360, height: 360, right: -140, top: -180, background: "#4b3b86", opacity: 0.8 }} />
          <Glow style={{ width: 300, height: 300, left: -140, bottom: -160, background: "#8f4e3d", opacity: 0.5 }} />
          <MinutesSceneNarrow />
        </div>
      </section>
    </>
  );
}

const TASKS_LEAD = "Give a task to a committee or to one person, or leave it up for grabs.";

function TasksSection() {
  return (
    <>
      <section className="wrap only-wide" style={{ padding: "150px 208px 0", textAlign: "center" }} aria-labelledby="tasks-w">
        <div className="lab">Tasks</div>
        <h2 className="d h48" id="tasks-w">
          Who has it, and by when.
        </h2>
        <p className="lead" style={{ margin: "10px auto 0", fontSize: 15.5, lineHeight: "23px" }}>
          {TASKS_LEAD}{" "}
          <Link className="go" href="/tasks" style={{ marginLeft: 6 }}>
            Tasks
          </Link>
        </p>
        <div className="pn zm" style={{ marginTop: 20, textAlign: "left", height: 540 }}>
          <Glow style={{ width: 640, height: 640, left: 320, top: -380, background: "#4b3b86", opacity: 0.8 }} />
          <Glow style={{ width: 560, height: 560, right: -220, bottom: -300, background: "#23636e", opacity: 0.7 }} />
          <Glow style={{ width: 480, height: 480, left: -200, bottom: -280, background: "#8f4e3d", opacity: 0.5 }} />
          <TasksScene />
        </div>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="tasks-n">
        <Head label="Tasks" title="Who has it, and by when." id="tasks-n">
          <p>{TASKS_LEAD}</p>
          <Link className="go" href="/tasks">
            Tasks
          </Link>
        </Head>
        <div className="pp">
          <Glow style={{ width: 360, height: 360, left: 20, top: -220, background: "#4b3b86", opacity: 0.8 }} />
          <Glow style={{ width: 300, height: 300, right: -140, bottom: -160, background: "#23636e", opacity: 0.7 }} />
          <TasksScene narrow />
        </div>
      </section>
    </>
  );
}

const ASK_LEAD =
  "Answers come from your chapter's own messages, minutes and documents, with the source shown.";

function AskSection() {
  return (
    <>
      <section className="band only-wide" aria-labelledby="ask-w">
        <WashField fade="both" />
        <div className="wrap" style={{ padding: "150px 80px 110px" }}>
          <div className="split" style={{ gap: 60 }}>
            <div>
              <div className="lab">Ask</div>
              <h2 className="d h48" id="ask-w" style={{ lineHeight: 1.05, maxWidth: "15ch" }}>
                Ask about something from three years ago.
              </h2>
            </div>
            <div style={{ width: 400, flex: "none", paddingBottom: 8 }}>
              <p className="lead" style={{ fontSize: 18, lineHeight: "28px" }}>
                {ASK_LEAD}
              </p>
              <Link className="go" href="/ask" style={{ marginTop: 18 }}>
                Ask
              </Link>
            </div>
          </div>
          <div className="pn bare askc" style={{ marginTop: -44, height: 484 }}>
            <AskScene />
          </div>
        </div>
      </section>
      <section className="sec2 only-narrow" aria-labelledby="ask-n">
        <Head label="Ask" title="Ask about something from three years ago." id="ask-n">
          <p>{ASK_LEAD}</p>
          <Link className="go" href="/ask">
            Ask
          </Link>
        </Head>
        <div className="pp">
          <Glow style={{ width: 380, height: 380, left: -160, top: -200, background: "#4b3b86", opacity: 0.85 }} />
          <Glow style={{ width: 280, height: 280, right: -120, top: 60, background: "#6b5619", opacity: 0.5 }} />
          <AskScene narrow />
        </div>
      </section>
    </>
  );
}

/**
 * What a search engine reads about the product. No offers: production has
 * no plan to sign up to while the site is a waitlist.
 */
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Frapp",
  applicationCategory: "CommunicationApplication",
  operatingSystem: "iOS, Android, macOS, Windows, Web",
  url: "https://frapp.live",
  description:
    "Frapp is a chat app for your chapter, with channels and direct messages. What gets said there turns into events, tasks and answers.",
  brand: { "@type": "Brand", name: "Frapp" },
};

export default function Home() {
  return (
    <SiteShell barWidth={1160}>
      <HeroWide />
      <HeroNarrow />
      <ChatSection />
      <AppsSection />
      <EventsSection />
      <MinutesSection />
      <TasksSection />
      <AskSection />
      <WeekSection />
      <FeatureList />
      {/* Last, so the hero stays the first thing inside `main`. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
    </SiteShell>
  );
}
