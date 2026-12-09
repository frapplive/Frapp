import { Crest } from "../site/crest";
import { FlipButton, FrappCard } from "../site/frapp-card";

const YOU = ["Sent three messages.", "Took notes at one meeting.", "Pressed Add four times."];
const FRAPP = [
  "Counted who checked in.",
  "Drafted the minutes.",
  "Suggested four tasks from the notes.",
  "Nudged Jordan about the alumni house.",
  "Noticed the alumni dinner was missing.",
  "Caught you up on the tailgate.",
];

export function WeekCards() {
  return (
    <>
      <FrappCard title="Frapp nudged Jordan" when="Wednesday, 4:30 PM">
        <div className="ft">Ask if the alumni house is free</div>
        <div className="fs">Due Friday and not started yet. A good first step is to text the house manager.</div>
        <div className="fa">
          <FlipButton label="See the task" done="Opened" />
        </div>
      </FrappCard>
      <FrappCard title="Frapp noticed" when="Friday, 9:00 AM">
        <div className="ft">Alumni holiday dinner</div>
        <div className="fs">Held on December 12, 2025. I don&apos;t see it on this year&apos;s calendar.</div>
        <div className="fa">
          <FlipButton label="Add to calendar" done="On the calendar" />
          <FlipButton label="Dismiss" done="Dismissed" ghost />
        </div>
      </FrappCard>
      <FrappCard title="Frapp caught you up" when="Saturday, 10:40 AM">
        <div className="fs" style={{ marginTop: 10 }}>
          64 new messages in # tailgate
        </div>
        <div className="pt">
          <b>For you</b>Tess asked if you can cover the door at 9.
        </div>
        <div className="pt">
          <b>Decided</b>The tailgate is at 11 in lot C. Bring chairs.
        </div>
        <div className="pt">
          <b>Dates</b>Parking passes are due to the school by December 12.
        </div>
        <div className="fs" style={{ marginTop: 14 }}>
          Each line opens the message it came from.
        </div>
      </FrappCard>
    </>
  );
}

/** "One week on Frapp": what you did, what Frapp did, and three of its cards. */
export function WeekSection() {
  return (
    <section className="wrap sec week" aria-labelledby="week-title">
      <div className="fh" style={{ fontSize: 15 }}>
        <Crest />
        <span>One week on Frapp</span>
      </div>
      <h2 className="d h48" id="week-title">
        You say it once. Frapp does the rest.
      </h2>
      <div className="led">
        <div>
          <h3>You, this week</h3>
          {YOU.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
        <div>
          <h3>
            <Crest />
            Frapp, this week
          </h3>
          <div className="six">
            {FRAPP.map((l) => (
              <p key={l}>{l}</p>
            ))}
          </div>
        </div>
      </div>
      <div className="fig only-wide" style={{ marginTop: 26 }}>
        <WeekCards />
      </div>
      <div className="hs only-narrow">
        <WeekCards />
      </div>
    </section>
  );
}
