"use client";

import { useId, useState } from "react";
import {
  FIND_KINDS,
  type FindFlow,
  type TypedStep,
} from "@repo/hooks/use-find-flow";
import { CHAPTER_NAME_MAX_LENGTH, START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Field, TextField } from "../../ui/field";
import type { Leaving } from "../leaving";
import { StepForm } from "../sign-in-steps";
import { Aside, useAround, WithResults } from "../stage";
import { Refused } from "../words";
import { LinkWords } from "./cards";
import { useLitLine } from "./lit-line";
import { Schools } from "./schools";

/** An invite link, or a whole message with one in it. */
export function LinkField({
  flow,
}: {
  flow: Pick<
    FindFlow,
    "link" | "typeLink" | "linkError" | "openLink" | "member"
  >;
}) {
  const { beside } = useAround();
  const why = useId();
  return (
    <StepForm onSubmit={flow.openLink}>
      <Field label={START_WORDS.linkLabel} wrong={flow.linkError && why}>
        <TextField
          value={flow.link}
          // A member lands here, with their invites over it: a phone's
          // keyboard waits until they mean to type.
          autoFocus={beside || !flow.member}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder={START_WORDS.linkHint}
          enterKeyHint="go"
          onChange={(event) => flow.typeLink(event.target.value)}
        />
      </Field>
      <Refused id={why}>{flow.linkError}</Refused>
      <Button type="submit" variant="main" className="fr:w-full">
        {START_WORDS.openLink}
      </Button>
    </StepForm>
  );
}

/**
 * One thing typed about a chapter nobody has heard of, and Next. A school has
 * the ones on Frapp's own list with it, and is kept as typed when it is none
 * of them.
 */
export function TypedField({ flow, at }: { flow: FindFlow; at: TypedStep }) {
  const { beside } = useAround();
  // The one that is leaving still holds a phone's keyboard for the next, out
  // of sight: what reaches it (a second Enter) isn't meant for the next.
  const here = flow.step === at;
  const label = START_WORDS[at];
  // Beside the house the schools lie over Next, so Escape, and leaving the
  // field, put them away.
  const [away, setAway] = useState(false);
  const schools = here && !away ? flow.schools : null;
  const line = useLitLine({
    // None until it is moved to: Enter is Next, and keeps what was typed.
    lines: schools?.rows.length ?? 0,
    take: (index) => {
      const school = schools?.rows[index];
      if (school) flow.pickSchool(school);
    },
  });
  return (
    <StepForm
      onSubmit={() => {
        if (here) flow.next();
      }}
    >
      <div
        className="fr:contents"
        onFocus={() => setAway(false)}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (beside && !currentTarget.contains(relatedTarget)) setAway(true);
        }}
      >
        <Field
          label={label}
          // Over a phone's field the schools take its place: with the keyboard
          // up there isn't room for both.
          className={
            schools && !beside ? "fr:[&>label]:opacity-hidden" : undefined
          }
        >
          <WithResults
            results={
              schools ? (
                <Schools
                  {...schools}
                  lit={line.lit}
                  lineId={line.lineId}
                  onPick={flow.pickSchool}
                />
              ) : null
            }
          >
            <TextField
              value={here ? flow.typedIn : ""}
              autoFocus
              autoCapitalize="words"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              maxLength={CHAPTER_NAME_MAX_LENGTH}
              placeholder={
                at === "chapter" ? START_WORDS.chapterHint : undefined
              }
              enterKeyHint="next"
              aria-activedescendant={line.active}
              onKeyDown={(event) => {
                if (event.key === "Escape" && schools) setAway(true);
                else line.keys(event);
              }}
              onChange={(event) => {
                if (!here) return;
                setAway(false);
                line.startOver();
                flow.typeIn(event.target.value);
              }}
            />
          </WithResults>
        </Field>
      </div>
      <div role="status" className="fr:sr-only">
        {schools && !schools.behind
          ? START_WORDS.schoolCount(schools.rows.length)
          : null}
      </div>
      <Button
        type="submit"
        variant="main"
        // As far from its field as a button under a line for what was refused.
        className="fr:mt-1.5 fr:w-full"
        unmet={here && !flow.enough ? START_WORDS.needed(label) : null}
      >
        {START_WORDS.next}
      </Button>
    </StepForm>
  );
}

/** What kind of organization it is. A press is the answer, and goes on. */
export function Kinds({ flow }: { flow: FindFlow }) {
  const { beside } = useAround();
  return (
    <div
      role="group"
      aria-label={START_WORDS.kindTitle}
      className={cn(
        "fr:flex fr:flex-wrap fr:gap-2",
        !beside && "fr:justify-center",
      )}
    >
      {FIND_KINDS.map(({ value, label }) => (
        <Button
          key={value}
          track={label}
          variant={flow.kind === value ? "main" : "quiet"}
          aria-pressed={flow.kind === value}
          onClick={() => flow.pickKind(value)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

/** "Try another sign-in": signs out, to the ways in. */
export function AnotherSignIn({
  who,
  ask,
  leaving,
}: {
  /** Whose account this is. */
  who: string | null;
  /** What the other sign-in is for, where the screen doesn't say. */
  ask: string | null;
  leaving: Leaving;
}) {
  const { beside } = useAround();
  return (
    <Aside>
      <div
        className={cn(
          "fr:text-meta fr:text-text-faint",
          !beside && "fr:text-center",
        )}
      >
        {who ? <p className="fr:m-0 fr:wrap-anywhere">{who}</p> : null}
        <p className="fr:m-0">
          {ask ? `${ask} ` : null}
          <LinkWords quiet held={leaving.busy} onClick={leaving.out}>
            {START_WORDS.otherSignIn}
          </LinkWords>
        </p>
      </div>
    </Aside>
  );
}
