import { FlipButton, FrappCard } from "../site/frapp-card";

/*
 * The Frapp Intelligence cards on Tasks, Documents and Ask, from the canvas's
 * `fi_*` parts. Made-up chapter, made-up names. Each one is something Frapp does in
 * the app today or waits for a yes on; none promises what it does not do.
 */

const MoreTime = (
  <FrappCard key="moretime" title="Frapp approved one more day">
    <div className="ft">Send grad dinner invitations</div>
    <div className="fs">
      Miles has an exam on the due date, so it&apos;s due a day later.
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

const FromFile = (
  <FrappCard key="file" title="Frapp answered from the file">
    <div className="you">how much are dues this semester</div>
    <div className="ft" style={{ marginTop: 12 }}>
      $450, due by the second Friday of the semester.
    </div>
    <div className="fa">
      <span className="src">Budget, fall 2026</span>
    </div>
  </FrappCard>
);

const Private = (
  <FrappCard key="private" title="Frapp checked who can open it">
    <div className="ft">
      Only the recruitment committee can open the recruitment budget.
    </div>
  </FrappCard>
);

const Series = (
  <FrappCard key="series" title="Frapp set it up">
    <div className="you">put our meeting on the calendar every sunday at 7</div>
    <div className="fr">
      <div>
        <div className="h">Weekly meeting</div>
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
      Your chapter&apos;s documents, minutes and records don&apos;t say.
    </div>
  </FrappCard>
);

export const FRAPP_CARDS = {
  tasks: [MakeTask, MoreTime],
  documents: [FromFile, Private],
  ask: [Series, NextStep, NoGuess],
} as const;
