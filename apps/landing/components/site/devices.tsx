import Link from "next/link";
import { ROUTES } from "../../lib/site";
import { Crest } from "./crest";
import { Glow } from "./glow";
import { Glyph } from "./glyph";
import { AndroidIcon, AppleIcon, WebIcon, WindowsIcon } from "./platform-icons";
import { PEOPLE, type Person } from "./who";

/*
 * Frapp on a computer, in a browser and on a phone, each showing a different
 * part of the same chapter's week: the # tailgate chat on the desktop app,
 * the week's events in the browser, Jordan's tasks on the phone. One app,
 * three places, three things it does (Paul, 2026-12-09: not three copies of
 * one screen).
 */
const LINES: { who: Person; text: string }[] = [
  { who: PEOPLE.elias, text: "tailgate at 11, lot C" },
  { who: PEOPLE.tess, text: "i can drive 4" },
  { who: PEOPLE.maya, text: "@Jordan can you bring the grill" },
  { who: PEOPLE.jordan, text: "yeah i got it" },
];

function Messages({ count }: { count: number }) {
  return (
    <div className="ms">
      {LINES.slice(0, count).map((l) => (
        <div key={l.text} className="m">
          <i style={{ background: l.who.bg, color: l.who.fg }}>{l.who.initials}</i>
          <div>
            <div className="n">{l.who.name}</div>
            <div className="x">{l.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Lights() {
  return (
    <span className="d-lights">
      <i />
      <i />
      <i />
    </span>
  );
}

/** The desktop app, Mac or Windows: channels and the # tailgate chat. */
export function DesktopWindow() {
  return (
    <div className="dvw dk" aria-hidden="true">
      <div className="bar">
        <Lights />
        <span className="d-title">
          <Crest width={11} height={13} />
          Frapp
        </span>
      </div>
      <div className="bd">
        <div className="rl">
          <div className="h">Channels</div>
          <div># everyone</div>
          <div className="on"># tailgate</div>
          <div># house</div>
          <div># rush</div>
          <div className="h" style={{ marginTop: 8 }}>
            Direct messages
          </div>
          <div>Tess Vaughn</div>
          <div>Maya Kim</div>
        </div>
        <div className="ch">
          <div className="hd">
            # tailgate<span>31 members</span>
          </div>
          <Messages count={4} />
          <div className="cp">Message # tailgate</div>
        </div>
      </div>
    </div>
  );
}

// Dates match the rest of Home: the Events scene's chapter meeting is
// Sunday, November 29, and the minutes keep grad dinner on April 18. Only a
// state the app shows: events are required or not, with no RSVP.
const EVENTS = [
  { month: "Nov", date: "28", title: "Tailgate", when: "11:00 AM · Lot C", tag: null },
  { month: "Nov", date: "29", title: "Chapter", when: "7:00 PM · Main lounge", tag: "Required" },
  { month: "Apr", date: "18", title: "Grad dinner", when: "6:00 PM · The hall", tag: null },
];

/** Frapp in a browser at app.frapp.live: the week's events. */
export function BrowserWindow() {
  return (
    <div className="dvw wb" aria-hidden="true">
      <div className="bar">
        <Lights />
        <span className="tab">
          <Crest width={11} height={13} />
          Events · Frapp
        </span>
        <span className="url">app.frapp.live/events</span>
      </div>
      <div className="bd">
        <div className="d-nv">
          <span>
            <Glyph name="chat" size={16} />
          </span>
          <span className="on">
            <Glyph name="events" size={16} />
          </span>
          <span>
            <Glyph name="tasks" size={16} />
          </span>
          <span>
            <Glyph name="meetings" size={16} />
          </span>
          <span>
            <Glyph name="documents" size={16} />
          </span>
        </div>
        <div className="d-ev">
          <div className="d-eh">
            Events<span>Upcoming</span>
          </div>
          {EVENTS.map((e) => (
            <div key={e.title} className="d-er">
              <div className="d-dt">
                <b>{e.date}</b>
                {e.month}
              </div>
              <div className="d-et">
                <div className="n">
                  {e.title}
                  {e.tag ? <span className="d-tg">{e.tag}</span> : null}
                </div>
                <div className="s">{e.when}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Jordan's own: the alumni house is his from the minutes (not started yet,
// as Home's Week section says), the grill from the hero's chat.
const TASKS = [
  { title: "Book the bus for formal", due: "Thursday", done: false },
  { title: "Ask if the alumni house is free", due: "Friday", done: false },
  { title: "Bring the grill", due: "Saturday", done: false },
  { title: "Return the folding tables", due: "Monday", done: true },
];

/** The phone app, iPhone or Android: Jordan's tasks. */
export function PhoneScreen() {
  return (
    <div className="dvw ph" aria-hidden="true">
      <div className="d-sb">
        <span>9:41</span>
        <i className="d-island" />
      </div>
      <div className="d-pt">Tasks</div>
      <div className="d-ps">Yours</div>
      <div className="d-tl">
        {TASKS.map((t) => (
          <div key={t.title} className={t.done ? "d-tr d-done" : "d-tr"}>
            <i className="d-ck" />
            <div>
              <div className="n">{t.title}</div>
              <div className="s">{t.due}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="d-tb">
        <span>
          <Glyph name="chat" size={18} />
        </span>
        <span>
          <Glyph name="events" size={18} />
        </span>
        <span className="on">
          <Glyph name="tasks" size={18} />
        </span>
        <span>
          <Glyph name="meetings" size={18} />
        </span>
      </div>
    </div>
  );
}

/** A platform pair as the Apps section names it: marks, then the words. */
const PAIRS = [
  { key: "web", name: "Web", icons: [WebIcon] },
  { key: "desktop", name: "Mac and Windows", icons: [AppleIcon, WindowsIcon] },
  { key: "phone", name: "iPhone and Android", icons: [AppleIcon, AndroidIcon] },
] as const;

function PairLabel({ pair }: { pair: (typeof PAIRS)[number] }) {
  return (
    <>
      <span className="ic">
        {pair.icons.map((Icon, i) => (
          <Icon key={i} size={17} />
        ))}
      </span>
      {pair.name}
    </>
  );
}

/**
 * The three devices overlapping on one stage, the way Linear, Todoist and
 * Airwallex show theirs (Mobbin, 2026-12-09). With `chips`, each device
 * carries a glass chip naming its platforms, linking to the Apps page.
 */
export function DeviceStage({ chips = false }: { chips?: boolean }) {
  return (
    <div className="stage">
      <div className="sw">
        <BrowserWindow />
      </div>
      <div className="sd">
        <DesktopWindow />
      </div>
      <div className="sp">
        <PhoneScreen />
      </div>
      {chips
        ? PAIRS.map((p) => (
            <Link key={p.key} className={`chip c-${p.key}`} href={ROUTES.apps}>
              <PairLabel pair={p} />
            </Link>
          ))
        : null}
    </div>
  );
}

/** The narrow pair: the desktop app behind, the phone in front. */
export function DevicePair() {
  return (
    <div className="devpair" aria-hidden="true">
      <div className="dk2">
        <DesktopWindow />
      </div>
      <div className="pk">
        <PhoneScreen />
      </div>
    </div>
  );
}

/** The narrow list under the pair: one row per platform pair, marks first. */
export function PairRows() {
  return (
    <div className="rows prs">
      {[...PAIRS].reverse().map((p) => (
        <Link key={p.key} className="li" href={ROUTES.apps}>
          <span className="h">
            <PairLabel pair={p} />
          </span>
        </Link>
      ))}
    </div>
  );
}

/** The Apps panel's light: violet behind the browser, teal behind the phone. */
export function AppsGlows() {
  return (
    <>
      <Glow style={{ width: 760, height: 760, left: -220, top: -340, background: "#4b3b86", opacity: 0.85 }} />
      <Glow style={{ width: 520, height: 520, left: 420, bottom: -340, background: "#8f4e3d", opacity: 0.55 }} />
      <Glow style={{ width: 620, height: 620, right: -220, top: -200, background: "#23636e", opacity: 0.8 }} />
    </>
  );
}
