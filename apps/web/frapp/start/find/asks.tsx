"use client";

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
import { Aside, useAround } from "../stage";
import { Refused } from "../words";
import { LinkWords } from "./cards";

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
      <Field label={START_WORDS.linkLabel}>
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
      <Refused>{flow.linkError}</Refused>
      <Button type="submit" variant="main" className="fr:w-full">
        {START_WORDS.openLink}
      </Button>
    </StepForm>
  );
}

/** One thing typed about a chapter nobody has heard of, and Next. */
export function TypedField({ flow, at }: { flow: FindFlow; at: TypedStep }) {
  // The one that is leaving still holds a phone's keyboard for the next, out
  // of sight: what reaches it (a second Enter) isn't meant for the next.
  const here = flow.step === at;
  const label = START_WORDS[at];
  return (
    <StepForm
      onSubmit={() => {
        if (here) flow.next();
      }}
    >
      <Field label={label}>
        <TextField
          value={here ? flow.typedIn : ""}
          autoFocus
          autoCapitalize="words"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          placeholder={at === "chapter" ? START_WORDS.chapterHint : undefined}
          enterKeyHint="next"
          onChange={(event) => {
            if (here) flow.typeIn(event.target.value);
          }}
        />
      </Field>
      <Button
        type="submit"
        variant="main"
        className="fr:w-full"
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

/** "Used Frapp before? Try another sign-in": signs out, to the ways in. */
export function AnotherSignIn({
  who,
  ask,
  leaving,
}: {
  /** Whose account this is. */
  who: string | null;
  ask: string;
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
          {ask}{" "}
          <LinkWords quiet held={leaving.busy} onClick={leaving.out}>
            {START_WORDS.otherSignIn}
          </LinkWords>
        </p>
      </div>
    </Aside>
  );
}
