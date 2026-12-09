import { FlipButton, FrappCard } from "../site/frapp-card";

/*
 * The Frapp Intelligence cards on each feature page, from the canvas's `fi_*`
 * parts. Made-up chapter, made-up names. Each one is something Frapp does in
 * the app today or waits for a yes on; none promises what it does not do.
 */

const Catch = (
  <FrappCard key="catch" title="Frapp caught you up" when="Saturday, 10:40 AM">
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
);

const InChannel = (
  <FrappCard key="inchannel" title="Frapp answered in the channel">
    <div className="you">@Frapp what time is the tailgate</div>
    <div className="ft" style={{ marginTop: 12 }}>
      11:00 AM on Saturday, in lot C.
    </div>
    <div className="fa">
      <span className="src"># tailgate</span>
    </div>
  </FrappCard>
);

const Agenda = (
  <FrappCard key="agenda" title="Frapp suggested the agenda" when="For Sunday">
    <div className="fr">
      <div>
        <div className="h">Back steps</div>
        <div className="s">Tabled from November 15</div>
      </div>
      <FlipButton label="Add" done="Added" />
    </div>
    <div className="fr">
      <div>
        <div className="h">Grad dinner venue</div>
        <div className="s">From the minutes of November 22</div>
      </div>
      <FlipButton label="Add" done="Added" />
    </div>
  </FrappCard>
);

const Year = (
  <FrappCard key="year" title="Frapp noticed" when="Friday, 9:00 AM">
    <div className="ft">Alumni holiday dinner</div>
    <div className="fs">Held on December 12, 2025. I don&apos;t see it on this year&apos;s calendar.</div>
    <div className="fa">
      <FlipButton label="Add to calendar" done="On the calendar" />
      <FlipButton label="Dismiss" done="Dismissed" ghost />
    </div>
  </FrappCard>
);

const Points = (
  <FrappCard key="points" title="Frapp set it up">
    <div className="you">give 5 points to everyone who came to chapter tonight</div>
    <div className="ft" style={{ marginTop: 12 }}>
      5 points each to the 44 members who checked in.
    </div>
    <div className="fa">
      <FlipButton label="Give points" done="Points given" />
      <FlipButton label="Edit" done="Edit" ghost />
    </div>
  </FrappCard>
);

const Nudge = (
  <FrappCard key="nudge" title="Frapp nudged Jordan" when="Wednesday, 4:30 PM">
    <div className="ft">Ask if the alumni house is free</div>
    <div className="fs">Due Friday and not started yet. A good first step is to text the house manager.</div>
    <div className="fa">
      <FlipButton label="See the task" done="Opened" />
    </div>
  </FrappCard>
);

const MoreTime = (
  <FrappCard key="moretime" title="Frapp approved one more day">
    <div className="ft">Send grad dinner invitations</div>
    <div className="fs">
      Miles asked for more time because of an exam on the due date. It is now due March 2, and no officer
      had to step in.
    </div>
  </FrappCard>
);

const MakeTask = (
  <FrappCard key="maketask" title="Frapp set it up">
    <div className="you">make a task for Jordan to book the bus by Friday</div>
    <div className="fr">
      <div>
        <div className="h">Book the bus</div>
        <div className="s">Jordan Ellis · Due Friday</div>
      </div>
      <FlipButton label="Create task" done="Created" />
    </div>
  </FrappCard>
);

const Draft = (
  <FrappCard key="draft" title="Frapp drafted the minutes" when="Sunday, 7:58 PM">
    <div className="pt">Grad dinner stays April 18. Jordan is asking if the alumni house is free.</div>
    <div className="pt">Invitations go out to graduates by March 1.</div>
    <div className="pt">The house committee fixes the back steps before the alumni come.</div>
    <div className="fa">
      <FlipButton label="Review and post" done="Posted to the chapter" />
      <span className="fs" style={{ margin: "0 0 0 6px" }}>
        Written from 52 minutes of notes
      </span>
    </div>
  </FrappCard>
);

const TaskSuggest = (
  <FrappCard key="tasksug" title="Frapp suggested four tasks">
    <div className="ft">Ask if the alumni house is free</div>
    <div className="fs">Jordan Ellis · Due Friday</div>
    <div className="fs quote">
      From the notes: &quot;Jordan thinks the alumni house is free that weekend but nobody has asked.&quot;
    </div>
    <div className="fa">
      <FlipButton label="Add" done="Added" />
      <span className="fs" style={{ margin: "0 0 0 6px" }}>
        and three more
      </span>
    </div>
  </FrappCard>
);

const Dates = (
  <FrappCard key="dates" title="Frapp pulled out the dates">
    {[
      ["December 6", "Next meeting, required"],
      ["December 12", "Parking passes due"],
      ["March 1", "Invitations go out"],
      ["April 18", "Grad dinner"],
    ].map(([day, what]) => (
      <div key={day} className="fr">
        <div className="h">{day}</div>
        <div className="s">{what}</div>
      </div>
    ))}
  </FrappCard>
);

const FromFile = (
  <FrappCard key="file" title="Frapp answered from the file">
    <div className="you">how much are dues this semester</div>
    <div className="ft" style={{ marginTop: 12 }}>
      $450, due by the second Friday of the semester.
    </div>
    <div className="fa">
      <span className="src">Budget, fall 2026</span>
      <span className="fs" style={{ margin: "0 0 0 6px" }}>
        Opens the file at that page
      </span>
    </div>
  </FrappCard>
);

const Private = (
  <FrappCard key="private" title="Frapp checked who can open it">
    <div className="ft">The rush budget is only open to the rush committee.</div>
    <div className="fs">Frapp answers from it for them, and keeps it out of answers for everyone else.</div>
  </FrappCard>
);

const Series = (
  <FrappCard key="series" title="Frapp set it up">
    <div className="you">put chapter on the calendar every sunday at 7</div>
    <div className="fr">
      <div>
        <div className="h">Chapter meeting</div>
        <div className="s">Every Sunday until February 21, 2027 · 13 times</div>
      </div>
      <FlipButton label="Create events" done="Created" />
    </div>
  </FrappCard>
);

const NextStep = (
  <FrappCard key="next" title="Frapp offered the next step">
    <div className="fs" style={{ marginTop: 10 }}>
      &quot;Invitations to graduates still need someone.&quot;
    </div>
    <div className="fr">
      <div>
        <div className="h">Send grad dinner invitations</div>
        <div className="s">Nobody yet · Due March 1</div>
      </div>
      <FlipButton label="Add task" done="Added" />
    </div>
  </FrappCard>
);

const NoGuess = (
  <FrappCard key="noguess" title="Frapp did not guess">
    <div className="you">who won intramurals in 2019</div>
    <div className="ft" style={{ marginTop: 12 }}>
      I couldn&apos;t find that in your chapter&apos;s documents, minutes or records.
    </div>
    <div className="fs">An answer with no source is never shown.</div>
  </FrappCard>
);

export const FRAPP_CARDS = {
  chat: [Catch, InChannel],
  events: [Agenda, Year, Points],
  tasks: [Nudge, MoreTime, MakeTask],
  minutes: [Draft, TaskSuggest, Dates],
  documents: [FromFile, Private],
  ask: [Series, NextStep, NoGuess],
} as const;
