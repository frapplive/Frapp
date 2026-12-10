import { Crest } from "../site/crest";
import { Glyph } from "../site/glyph";
import { PEOPLE, Who } from "../site/who";

/*
 * The hero's conversation. The viewer is Jordan Ellis: in the app only the
 * person who asks @Frapp sees the question and its answer until they post it,
 * so the hero shows it from the asker's side (Paul, 2026-12-01).
 */
export const HERO_QUESTION = "what still needs to happen for grad dinner";
export const HERO_ANSWER = "You have the hall, due Friday. Nobody has the invitations yet.";
export const HERO_REPLY = "yeah i got it";

export function EventChip({ required = true }: { required?: boolean }) {
  return (
    <div className="att">
      <Glyph name="events" size={17} />
      <b>Chapter meeting</b>
      Sunday, 7:00 PM{required ? " · Required" : ""}
    </div>
  );
}

export function FrappAnswer({ text, typing }: { text: string; typing?: boolean }) {
  return (
    <>
      <span className="who">
        <Crest />
      </span>
      <div>
        <div className="n">
          Frapp<span>from Tasks and Minutes</span>
        </div>
        <div className={typing ? "x caret" : "x"}>{text}</div>
      </div>
    </>
  );
}

export function AskLine() {
  return (
    <>
      <Who person={PEOPLE.jordan} />
      <div>
        <div className="n">
          Jordan Ellis<span>Thursday, 10:12 AM</span>
        </div>
        <div className="x">
          <b style={{ fontWeight: 600 }}>@Frapp</b> {HERO_QUESTION}
        </div>
      </div>
    </>
  );
}

export function EliasLine({ chip }: { chip: React.ReactNode }) {
  return (
    <>
      <Who person={PEOPLE.elias} />
      <div>
        <div className="n">
          Elias Brandt<span>Sunday, 9:02 AM</span>
        </div>
        <div className="x">chapter sunday at 7, mandatory</div>
        {chip}
      </div>
    </>
  );
}
