"use client";

import { useState } from "react";
import {
  FIND_KINDS,
  type FindFlow,
  type TypedStep,
} from "@repo/hooks/use-find-flow";
import type { FindSchools, FoundSchool } from "@repo/hooks/use-typed-school";
import { CHAPTER_NAME_MAX_LENGTH, START_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { cn } from "../../ui/cn";
import { Field, TextField } from "@repo/ui/web/field";
import type { Leaving } from "../leaving";
import { StepForm } from "../sign-in-steps";
import { Aside, useAround, WithResults } from "../stage";
import { LinkButton } from "@repo/ui/web/link-button";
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
  return (
    <StepForm onSubmit={flow.openLink}>
      <Field label={START_WORDS.linkLabel} wrong={flow.linkError}>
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
      <Button label={START_WORDS.openLink} type="submit" variant="main" wide />
    </StepForm>
  );
}

/**
 * One thing typed about a chapter nobody has heard of, and Next. A school has
 * the ones on Frapp's own list with it, and is kept as typed when it is none
 * of them.
 */
export function TypedField({ flow, at }: { flow: FindFlow; at: TypedStep }) {
  const label = START_WORDS[at];
  return (
    <WordsField
      here={flow.step === at}
      label={label}
      hint={at === "chapter" ? START_WORDS.chapterHint : undefined}
      value={flow.typedIn}
      onChange={flow.typeIn}
      schools={flow.schools}
      onPick={flow.pickSchool}
      unmet={flow.enough ? null : START_WORDS.needed(label)}
      action={START_WORDS.next}
      track="find-flow: next"
      onAction={flow.next}
    />
  );
}

/** A field, the schools it could be, and the button that takes what is in it. */
export function WordsField({
  here,
  label,
  hint,
  value,
  maxLength = CHAPTER_NAME_MAX_LENGTH,
  onChange,
  schools: found = null,
  onPick,
  unmet,
  pending = false,
  action,
  track,
  onAction,
}: {
  /**
   * This is the step that is up. The one that is leaving still holds a phone's
   * keyboard for the next, out of sight: what reaches it (a second Enter)
   * isn't meant for the next.
   */
  here: boolean;
  label: string;
  hint?: string;
  value: string;
  maxLength?: number;
  onChange: (typed: string) => void;
  schools?: FindSchools | null;
  onPick?: (school: FoundSchool) => void;
  unmet: string | null;
  pending?: boolean;
  action: string;
  /** What a press on it is recorded as. */
  track: string;
  onAction: () => void;
}) {
  const { beside } = useAround();
  // Beside the house the schools lie over Next, so Escape, and leaving the
  // field, put them away.
  const [away, setAway] = useState(false);
  const schools = here && !away ? found : null;
  const line = useLitLine({
    // None until it is moved to: Enter is Next, and keeps what was typed.
    lines: schools?.rows.length ?? 0,
    take: (index) => {
      const school = schools?.rows[index];
      if (school) onPick?.(school);
    },
  });
  return (
    <StepForm
      onSubmit={() => {
        if (here) onAction();
      }}
    >
      <div
        className="fr:contents"
        onFocus={() => setAway(false)}
        onBlur={({ currentTarget, relatedTarget }) => {
          if (beside && !currentTarget.contains(relatedTarget)) setAway(true);
        }}
      >
        <div
          className={
            schools && !beside ? "fr:[&_label]:opacity-hidden" : undefined
          }
        >
          <Field
            label={label}
            // Over a phone's field the schools take its place: with the keyboard
            // up there isn't room for both.
          >
            <WithResults
              results={
                schools ? (
                  <Schools
                    {...schools}
                    lit={line.lit}
                    lineId={line.lineId}
                    onPick={(school) => onPick?.(school)}
                  />
                ) : null
              }
            >
              <TextField
                value={here ? value : ""}
                autoFocus
                autoCapitalize="words"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                maxLength={maxLength}
                placeholder={hint}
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
                  onChange(event.target.value);
                }}
              />
            </WithResults>
          </Field>
        </div>
      </div>
      <div role="status" className="fr:sr-only">
        {schools && !schools.behind
          ? START_WORDS.schoolCount(schools.rows.length)
          : null}
      </div>
      <div className="fr:mt-1.5 fr:w-full">
        <Button
          label={action}
          type="submit"
          variant="main"
          track={track}
          // As far from its field as a button under a line for what was refused.
          wide
          pending={here && pending}
          unmet={here ? unmet : null}
        />
      </div>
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
          label={label}
          key={value}
          track={label}
          variant={flow.kind === value ? "main" : "quiet"}
          aria-pressed={flow.kind === value}
          onClick={() => flow.pickKind(value)}
        />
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
          <LinkButton
            tone="words"
            underlined
            size="meta"
            label={START_WORDS.otherSignIn}
            pending={leaving.busy}
            onClick={leaving.out}
          />
        </p>
      </div>
    </Aside>
  );
}
