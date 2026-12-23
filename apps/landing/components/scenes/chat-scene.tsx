"use client";

import { PEOPLE, Who, type Person } from "../site/who";
import { usePicker, useSeen } from "./motion";

type Msg = { who: Person; at: string; text: string };
/**
 * Each channel's conversation. `more` is a fourth line only the Chat page's
 * larger window has room for.
 */
const CHANNELS: {
  label: string;
  title: string;
  sub: string;
  composer: string;
  msgs: Msg[];
  more?: Msg;
}[] = [
  {
    label: "# everyone",
    title: "# everyone",
    sub: "48 members",
    composer: "Message # everyone",
    msgs: [
      {
        who: PEOPLE.elias,
        at: "9:02 AM",
        text: "meeting tonight at 7, mandatory",
      },
      { who: PEOPLE.tess, at: "9:10 AM", text: "lab til 8, sending an excuse" },
      { who: PEOPLE.jordan, at: "9:14 AM", text: "what's the door code" },
    ],
    more: { who: PEOPLE.maya, at: "9:15 AM", text: "i'll let you in" },
  },
  {
    label: "# tailgate",
    title: "# tailgate",
    sub: "31 members",
    composer: "Message # tailgate",
    msgs: [
      { who: PEOPLE.elias, at: "6:40 PM", text: "tailgate at 11, lot C" },
      { who: PEOPLE.maya, at: "8:06 PM", text: "what are we grilling" },
      { who: PEOPLE.jordan, at: "8:07 PM", text: "burgers, i have the grill" },
    ],
    more: { who: PEOPLE.tess, at: "8:15 PM", text: "i'll bring the speaker" },
  },
  {
    label: "# house",
    title: "# house",
    sub: "House committee",
    composer: "Message # house",
    msgs: [
      { who: PEOPLE.miles, at: "2:15 PM", text: "back steps are loose again" },
      { who: PEOPLE.tess, at: "2:31 PM", text: "it's on the house list" },
      { who: PEOPLE.elias, at: "2:40 PM", text: "needs to be done by april" },
    ],
    more: { who: PEOPLE.miles, at: "2:44 PM", text: "on it this weekend" },
  },
  {
    label: "# recruitment",
    title: "# recruitment",
    sub: "Recruitment committee",
    composer: "Message # recruitment",
    msgs: [
      {
        who: PEOPLE.maya,
        at: "4:20 PM",
        text: "3 people coming to the bbq thursday",
      },
      { who: PEOPLE.miles, at: "4:22 PM", text: "i can pick them up" },
      { who: PEOPLE.jordan, at: "4:30 PM", text: "adding them to the list" },
    ],
    more: { who: PEOPLE.elias, at: "4:41 PM", text: "get their numbers" },
  },
  {
    label: "Direct messages",
    title: "Tess Vaughn",
    sub: "Direct message",
    composer: "Message Tess Vaughn",
    msgs: [
      { who: PEOPLE.tess, at: "5:02 PM", text: "can you cover the door at 9" },
      { who: PEOPLE.jordan, at: "5:04 PM", text: "yeah til 10" },
      { who: PEOPLE.tess, at: "5:04 PM", text: "thanks" },
    ],
  },
];

function Messages({ msgs }: { msgs: Msg[] }) {
  return (
    <div className="ms">
      {msgs.map((m, i) => (
        <div key={i} className="mg">
          <Who person={m.who} />
          <div>
            <div className="n">
              {m.who.name}
              <span>{m.at}</span>
            </div>
            <div className="x">{m.text}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The Chat page's scene: the channel names large on the left, the open
 * channel's window on the right, switching every few seconds or on a click.
 */
export function ChannelsPanelScene() {
  const [ref, run] = useSeen<HTMLDivElement>();
  const { index, pick } = usePicker(run, CHANNELS.length, 3600, "pick-channel");
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div style={{ position: "absolute", left: 64, top: 124 }}>
        {CHANNELS.map((c, n) => (
          <button
            key={c.label}
            type="button"
            className="cw"
            aria-pressed={n === index}
            onClick={() => pick(n)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div
        className="cwn lg2"
        style={{ left: 560, top: 56, width: 656, height: 508 }}
      >
        <div className="tp">
          {CHANNELS.map((c, n) => (
            <div
              key={c.label}
              className={n === index ? "cg in" : "cg"}
              aria-hidden={n !== index}
            >
              <div className="tb2">
                {c.title}
                <span>{c.sub}</span>
              </div>
              <Messages msgs={c.more ? [...c.msgs, c.more] : c.msgs} />
              <div className="cm">{c.composer}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One channel at a time, each with its own conversation. Phone composition. */
export function ChannelsScene() {
  const [ref, run] = useSeen<HTMLDivElement>();
  const { index, pick } = usePicker(run, CHANNELS.length, 3600, "pick-channel");
  const ch = CHANNELS[index]!;
  return (
    <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6 }}>
      {CHANNELS.map((c, n) => (
        <button
          key={c.label}
          type="button"
          className="cw"
          aria-pressed={n === index}
          onClick={() => pick(n)}
        >
          {c.label}
        </button>
      ))}
      <div className="cwn stacked" style={{ marginTop: 18 }} aria-live="polite">
        <div className="tb2">
          {ch.title}
          <span>{ch.sub}</span>
        </div>
        <Messages msgs={ch.msgs} />
        <div className="cm">{ch.composer}</div>
      </div>
    </div>
  );
}
