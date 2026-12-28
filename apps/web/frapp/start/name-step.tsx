"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import { pingOf, yourFrame } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import type { HouseLook, HouseView, HouseYou } from "@repo/house-scene/view";
import {
  DISPLAY_NAME_MAX_LENGTH,
  REAL_NAME_COPY,
  START_WORDS,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { cn } from "../ui/cn";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { BrowserBack } from "./browser-back";
import type { HeldPhoto } from "./held-photo";
import { StepForm } from "./sign-in-steps";
import { Aside, Stage } from "./stage";
import { useSeen } from "./use-seen";
import { Later, Says, TermsLine } from "./words";

/**
 * Who you are, with your own frame over the fire filling in as you type
 * (`useNameStep`), the web's twin of the phone's `frapp/start/name-step.tsx`:
 * the last thing asked before a chapter is made or joined, so its button does
 * that. A name that is theirs already isn't asked for again: the step is their
 * name, and the button.
 */
export function NameStep({
  named,
  photo = null,
  room,
  look = "you",
  waiting = false,
  action,
  doing = false,
  onAction,
  more,
  unmet = null,
  agrees = false,
  back = null,
  browserBack,
  menu,
  layers,
}: {
  named: NameStepState;
  /** Your picture. A council's founder isn't asked for one. */
  photo?: HeldPhoto | null;
  /** The room this is in, with your frame in it. */
  room: (you: HouseYou) => HouseView;
  /** What of it fills in as you type. */
  look?: HouseLook;
  /** An invite's: the chapter is "Waiting on @you", and so is the frame. */
  waiting?: boolean;
  /** What the button does. */
  action: string;
  /** It is being done. */
  doing?: boolean;
  onAction: () => void;
  /** What else is asked, under the name. */
  more?: ReactNode;
  /** Why it can't be done yet, once there is a name. */
  unmet?: string | null;
  /** The button agrees to the Terms, which stand beside it. */
  agrees?: boolean;
  back?: (() => void) | null;
  /** Where that isn't the arrow's (`Stage`). */
  browserBack?: BrowserBack;
  /** The account's menu, where there is no other way out of it. */
  menu?: readonly MenuEntry[];
  /** What the button may have to ask first (`Stage`). */
  layers?: ReactNode;
}) {
  const first = useRef<HTMLInputElement>(null);
  const last = useRef<HTMLInputElement>(null);
  const { asks, name, ready, keepOld, known } = named;
  // A phone's keyboard would cover the room as they come into it.
  const { beside } = useSeen();
  // The box takes nothing until the name is known, which can be after the
  // step came up.
  useEffect(() => {
    const at = document.activeElement;
    if (known && beside && (at === document.body || at?.tagName === "MAIN"))
      first.current?.focus({ preventScroll: true });
  }, [known, beside]);
  useFailureToast(named.failure, {
    track: "name-step: failed",
    retry: named.readAgain ?? onAction,
  });
  const view = room(
    // It fills as they press, and that is what there is to see of the wait.
    yourFrame(
      { ...name, photo: photo?.print ?? named.photo },
      waiting && !doing,
    ),
  );
  const title = asks || !named.shown ? START_WORDS.nameTitle : named.shown;
  const hasPhoto = photo?.picked || named.photo !== null;
  const held = !known || doing;

  return (
    <Stage
      step="name"
      label={waiting ? `${START_WORDS.waitingOn}${START_WORDS.you}` : title}
      view={{ ...view, look }}
      back={doing ? null : back}
      browserBack={browserBack}
      menu={menu}
      layers={layers}
    >
      <Says
        title={waiting ? <WaitingOnYou accent={view.accent} /> : title}
        said={waiting && doing}
      />
      <StepForm
        onSubmit={() => {
          if (ready && !doing) onAction();
        }}
      >
        {asks ? (
          <div className="fr:flex fr:items-start fr:gap-2">
            <Box
              label={REAL_NAME_COPY.firstLabel}
              wrong={named.lineFor("first")}
            >
              <TextField
                ref={first}
                name="given-name"
                autoFocus={beside}
                value={name.first}
                disabled={held}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                autoComplete="given-name"
                autoCapitalize="words"
                autoCorrect="off"
                enterKeyHint="next"
                onKeyDown={(event) => goesOn(event, last.current)}
                onChange={(event) => named.type("first", event.target.value)}
                onBlur={() => named.leaveBox("first")}
              />
            </Box>
            <Box label={REAL_NAME_COPY.lastLabel} wrong={named.lineFor("last")}>
              <TextField
                ref={last}
                name="family-name"
                value={name.last}
                disabled={held}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                autoComplete="family-name"
                autoCapitalize="words"
                autoCorrect="off"
                enterKeyHint="done"
                // Return asks for the button, so it says what is wrong here
                // as leaving the box does, and goes back to a first name that
                // is still to give.
                onKeyDown={(event) => {
                  if (event.key === "Enter") named.leaveBox("last");
                  if (named.unfinished === "first")
                    goesOn(event, first.current);
                }}
                onChange={(event) => named.type("last", event.target.value)}
                onBlur={() => named.leaveBox("last")}
              />
            </Box>
          </div>
        ) : null}
        {keepOld ? (
          <Aside>
            <div className={cn(!keepOld.offered && "fr:invisible")}>
              <Checkbox
                track="name-step: keep old name"
                checked={keepOld.checked}
                onCheckedChange={keepOld.set}
                disabled={doing}
              >
                {keepOld.label}
              </Checkbox>
            </div>
          </Aside>
        ) : null}
        {more}
        <Button
          label={action}
          type="submit"
          variant="main"
          wide
          pending={doing}
          unmet={ready ? unmet : REAL_NAME_COPY.unmetWord}
          track="name-step: main action"
        />
      </StepForm>
      {photo ? (
        <Aside>
          <Later
            label={hasPhoto ? START_WORDS.changePhoto : START_WORDS.addPhoto}
            held={photo.picking || doing}
            onClick={photo.pick}
          />
          {photo.input}
        </Aside>
      ) : null}
      {agrees ? <TermsLine /> : null}
    </Stage>
  );
}

/** The key that says Next goes to the next box, and presses nothing. */
function goesOn(event: KeyboardEvent, next: HTMLInputElement | null) {
  // Enter also ends a word being composed.
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  next?.focus();
}

function Box({ children, ...field }: Parameters<typeof Field>[0]) {
  return (
    <div className="fr:flex-1">
      <Field {...field}>{children}</Field>
    </div>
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
