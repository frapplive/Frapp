"use client";

import type { ReactNode } from "react";
import { pingOf, yourFrame } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import type { HouseView, HouseYou } from "@repo/house-scene/view";
import {
  DISPLAY_NAME_MAX_LENGTH,
  REAL_NAME_COPY,
  START_WORDS,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import type { BrowserBack } from "./browser-back";
import type { HeldPhoto } from "./held-photo";
import { StepForm } from "./sign-in-steps";
import { Aside, Stage } from "./stage";
import { Later, Refused, Says, TermsLine } from "./words";

/**
 * Who you are, with your own frame over the fire filling in as you type
 * (`useNameStep`), the web's twin of the phone's `frapp/start/name-step.tsx`:
 * the last thing asked before a chapter is made or joined, so its button does
 * that. A name that is theirs already isn't asked for again: the step is their
 * name, and the button.
 */
export function NameStep({
  named,
  photo,
  room,
  waiting = false,
  line = null,
  action,
  doing = false,
  onAction,
  agrees = false,
  back = null,
  browserBack,
  layers,
}: {
  named: NameStepState;
  photo: HeldPhoto;
  /** The room this is in, with your frame in it. */
  room: (you: HouseYou) => HouseView;
  /** An invite's: the chapter is "Waiting on @you", and so is the frame. */
  waiting?: boolean;
  line?: string | null;
  /** What the button does. */
  action: string;
  /** It is being done. */
  doing?: boolean;
  onAction: () => void;
  /** The button agrees to the Terms, which stand beside it. */
  agrees?: boolean;
  back?: (() => void) | null;
  /** Where that isn't the arrow's (`Stage`). */
  browserBack?: BrowserBack;
  /** What the button may have to ask first (`Stage`). */
  layers?: ReactNode;
}) {
  const { asks, name, ready, keepOld } = named;
  useFailureToast(named.failure, {
    track: "name-step: failed",
    retry: named.readAgain ?? onAction,
  });
  const view = room(
    yourFrame({ ...name, photo: photo.print ?? named.photo }, waiting),
  );
  const title = asks || !named.shown ? START_WORDS.nameTitle : named.shown;
  const hasPhoto = photo.picked || named.photo !== null;
  const held = !named.known || doing;

  return (
    <Stage
      step="name"
      label={waiting ? `${START_WORDS.waitingOn}${START_WORDS.you}` : title}
      view={{ ...view, look: "you" }}
      back={doing ? null : back}
      browserBack={browserBack}
      layers={layers}
    >
      <Says
        title={waiting ? <WaitingOnYou accent={view.accent} /> : title}
        line={line}
      />
      <StepForm
        onSubmit={() => {
          if (ready && !doing) onAction();
        }}
      >
        {asks ? (
          <>
            <div className="fr:flex fr:items-start fr:gap-2">
              <Box label={REAL_NAME_COPY.firstLabel}>
                <TextField
                  name="given-name"
                  value={name.first}
                  disabled={held}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  autoComplete="given-name"
                  autoCapitalize="words"
                  autoCorrect="off"
                  enterKeyHint="next"
                  onChange={(event) => named.type("first", event.target.value)}
                  onBlur={() => named.leaveBox("first")}
                />
              </Box>
              <Box label={REAL_NAME_COPY.lastLabel}>
                <TextField
                  name="family-name"
                  value={name.last}
                  disabled={held}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  autoComplete="family-name"
                  autoCapitalize="words"
                  autoCorrect="off"
                  enterKeyHint="done"
                  onChange={(event) => named.type("last", event.target.value)}
                  onBlur={() => named.leaveBox("last")}
                />
              </Box>
            </div>
            <Refused>{named.lineFor("first") ?? named.lineFor("last")}</Refused>
          </>
        ) : null}
        {keepOld ? (
          <Aside>
            <Checkbox
              track="name-step: keep old name"
              checked={keepOld.checked}
              onCheckedChange={keepOld.set}
              disabled={doing}
            >
              {keepOld.label}
            </Checkbox>
          </Aside>
        ) : null}
        <Button
          type="submit"
          variant="main"
          className="fr:w-full"
          pending={doing}
          unmet={ready ? null : REAL_NAME_COPY.unmetWord}
          track="name-step: main action"
        >
          {action}
        </Button>
      </StepForm>
      <Aside>
        <Later
          label={hasPhoto ? START_WORDS.changePhoto : START_WORDS.addPhoto}
          held={photo.picking || doing}
          onClick={photo.pick}
        />
        {photo.input}
      </Aside>
      {agrees ? <TermsLine /> : null}
    </Stage>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Field label={label} className="fr:flex-1">
      {children}
    </Field>
  );
}

/** "Waiting on @you", the reader drawn as a chat draws a ping of them. */
function WaitingOnYou({ accent }: { accent: string }) {
  const ping = pingOf(accent);
  return (
    <>
      {START_WORDS.waitingOn}
      <span
        className="fr:rounded-chip fr:px-1 fr:font-semibold"
        style={{ color: ping.ink, backgroundColor: ping.tint }}
      >
        {START_WORDS.you}
      </span>
    </>
  );
}
