import { Crest } from "./crest";
import { PEOPLE, type Person } from "./who";

/*
 * Frapp drawn on a phone, a computer and in a browser: the same # tailgate
 * conversation on each, so the three read as one app.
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

function Rail() {
  return (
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
  );
}

function Channel({ count }: { count: number }) {
  return (
    <div className="ch">
      <div className="hd">
        # tailgate<span>31 members</span>
      </div>
      <Messages count={count} />
      <div className="cp">Message # tailgate</div>
    </div>
  );
}

export function PhoneDevice() {
  return (
    <div className="dvw ph" aria-hidden="true">
      <div className="ch">
        <div className="hd"># tailgate</div>
        <Messages count={3} />
        <div className="cp">Message # tailgate</div>
      </div>
    </div>
  );
}

export function DesktopDevice() {
  return (
    <div className="dvw" aria-hidden="true">
      <div className="bar">
        <Crest width={11} height={13} />
        Frapp
      </div>
      <div className="bd">
        <Rail />
        <Channel count={4} />
      </div>
    </div>
  );
}

export function WebDevice() {
  return (
    <div className="dvw sm" aria-hidden="true">
      <div className="bar">
        <span className="tab">
          <Crest width={11} height={13} />
          Frapp
        </span>
        <span className="url">app.frapp.live</span>
      </div>
      <div className="bd">
        <Rail />
        <Channel count={3} />
      </div>
    </div>
  );
}
