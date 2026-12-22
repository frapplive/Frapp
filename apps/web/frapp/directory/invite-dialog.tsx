"use client";

import { useId, useState, type KeyboardEvent } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  useInviteDraft,
  type useInviteJoinsAs,
  type useInviteRoleChoices,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { mintJoinUrl, splitAddresses } from "@repo/validation";
import { Button } from "../ui/button";
import { Radio } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { Dialog } from "../ui/dialog";
import {
  FILLED_FIELD_CLASS,
  FILLED_FOCUS_WITHIN_CLASS,
  FILLED_HOVER_WITHIN_CLASS,
} from "../ui/filled-field";
import { IconButton } from "../ui/icon-button";
import { PickerPill } from "../ui/picker";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { RoleToggleList } from "./member-roles";

/** Ticking a role here saves nothing until Send, so no row waits. */
const NONE_PENDING: ReadonlySet<string> = new Set();

/**
 * Inviting (#8315; the phone's `directory/invite-sheet.tsx` as a dialog).
 * Three things, top to bottom, as Slack's and Notion's invite dialogs lay
 * them out:
 *
 * - To: addresses become chips as they are typed or pasted; one that is
 *   not an address turns red and Send waits, saying why.
 * - Joins as: a dropdown drawn as a button, which opens the roles in the
 *   dialog's place: one base role or none, and any other roles as ticks
 *   (Paul, 2026-12-19: "select multiple roles if desired").
 * - Or share a link: the chapter's link that grants those same roles, with
 *   when it stops working and Copy, or Make a link when no link grants
 *   them. Nobody is ever handed a token (rulebook § 4).
 *
 * Send is the dialog's one commit, saying how many go ("Send 3 invites").
 */
export function InviteDialog({
  open,
  onOpenChange,
  chapterName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapterName: string | null;
}) {
  const draft = useInviteDraft({ open });
  const [pickingRoles, setPickingRoles] = useState(false);
  const { joinsAs, link } = draft;
  const toId = useId();
  const title = WORDS.inviteTo(chapterName ?? WORDS.title);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === "," || event.key === " ") {
      if (draft.typed.trim()) {
        event.preventDefault();
        draft.takeTyped();
      } else if (event.key === "Enter") {
        event.preventDefault();
      }
    } else if (
      event.key === "Backspace" &&
      !draft.typed &&
      draft.emails.length > 0
    ) {
      draft.dropLast();
    }
  };
  // Escape and a click away keep what was typed (principle 21,
  // `ui/unsaved-guard.tsx`): the draft is only emptied once it is sent. From
  // the roles view they step back to the invite rather than close it.
  const dismiss = (next: boolean) => {
    if (!next && pickingRoles) {
      setPickingRoles(false);
      return;
    }
    onOpenChange(next);
  };
  const submit = () =>
    draft.send(
      (line) => {
        toast({ line });
        setPickingRoles(false);
        onOpenChange(false);
      },
      (error) => toast({ line: `${WORDS.sendFailed}. ${errorCopy(error)}` }),
    );
  const copyLink = () => {
    if (!link) return;
    let url: string;
    try {
      url = mintJoinUrl(window.location.origin, link.token);
    } catch {
      toast({ line: WORDS.copyLinkFailed });
      return;
    }
    copyText(url, WORDS.linkCopied, WORDS.copyLinkFailed);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={dismiss}
      size="wide"
      title={pickingRoles ? WORDS.joinsAs : title}
      actions={
        pickingRoles ? (
          <Button onClick={() => setPickingRoles(false)}>{WORDS.done}</Button>
        ) : (
          <Button
            variant="main"
            unmet={draft.unmet}
            pending={draft.sending}
            onClick={submit}
          >
            {draft.sendLabel}
          </Button>
        )
      }
    >
      {pickingRoles ? (
        <JoinsAsList roles={draft.roles} joinsAs={joinsAs} />
      ) : (
        <div className="fr:flex fr:flex-col fr:gap-5">
          <div className="fr:flex fr:flex-col fr:gap-1.5">
            <span id={toId} className="fr:text-meta fr:text-text-muted">
              {WORDS.to}
            </span>
            <div
              className={cn(
                "fr:flex fr:min-h-control-large fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:px-control-inset fr:py-1.5",
                FILLED_FIELD_CLASS,
                FILLED_HOVER_WITHIN_CLASS,
                FILLED_FOCUS_WITHIN_CLASS,
              )}
            >
              {draft.emails.map((email) => (
                <Chip
                  key={email}
                  wrong={draft.wrong(email)}
                  onRemove={() => draft.remove(email)}
                  removeLabel={WORDS.removeAddress(email)}
                >
                  {email}
                </Chip>
              ))}
              <input
                type="email"
                aria-label={WORDS.inviteAddresses}
                aria-describedby={toId}
                placeholder={
                  draft.emails.length === 0 ? WORDS.inviteAddressesHint : ""
                }
                value={draft.typed}
                onChange={(event) => draft.setTyped(event.target.value)}
                onKeyDown={onKeyDown}
                onBlur={draft.takeTyped}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData("text");
                  if (splitAddresses(pasted).length > 1) {
                    event.preventDefault();
                    draft.take(`${draft.typed} ${pasted}`);
                    draft.setTyped("");
                  }
                }}
                className="fr:min-w-0 fr:flex-1 fr:basis-1/3 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:text-text-faint"
              />
            </div>
            {draft.loud ? (
              <span role="alert" className="fr:text-meta fr:text-bad">
                {draft.loud}
              </span>
            ) : null}
          </div>
          <div className="fr:flex fr:flex-col fr:items-start fr:gap-1.5">
            <span className="fr:text-meta fr:text-text-muted">
              {WORDS.joinsAs}
            </span>
            <PickerPill
              size="base"
              shown={joinsAs.summary}
              label={WORDS.joinsAs}
              onClick={() => setPickingRoles(true)}
            />
          </div>
          <div className="fr:flex fr:flex-col fr:gap-3 fr:border-t fr:border-line fr:pt-4">
            <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text-muted">
              {WORDS.orShareLink}
            </p>
            <div className="fr:flex fr:items-center fr:gap-2">
              <div className="fr:min-w-0 fr:flex-1">
                <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
                  {WORDS.linkTitle}
                </p>
                {draft.linkLine ? (
                  <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                    {draft.linkLine}
                  </p>
                ) : null}
              </div>
              {link ? (
                <IconButton
                  surface="filled"
                  label={WORDS.copyLink}
                  onClick={copyLink}
                >
                  <S.copy aria-hidden="true" />
                </IconButton>
              ) : (
                <Button
                  unmet={draft.linkUnmet}
                  pending={draft.makingLink}
                  onClick={() =>
                    draft.makeLink((error) =>
                      toast({
                        line: `${WORDS.makeLinkFailed}. ${errorCopy(error)}`,
                      }),
                    )
                  }
                >
                  {WORDS.makeLink}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/**
 * The roles a new member joins with: the base role as one answer of several
 * (or none), then every other role the viewer may invite into as a tick.
 */
function JoinsAsList({
  roles,
  joinsAs,
}: {
  roles: ReturnType<typeof useInviteRoleChoices>;
  joinsAs: ReturnType<typeof useInviteJoinsAs>;
}) {
  const group = useId();
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {roles.bases.length > 0 ? (
        <div
          role="radiogroup"
          aria-label={WORDS.baseRole}
          className="fr:flex fr:flex-col fr:gap-3"
        >
          <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text-muted">
            {WORDS.baseRole}
          </p>
          {roles.bases.map((choice) => (
            <Radio
              key={choice.id}
              name={group}
              checked={joinsAs.base === choice.name}
              onPick={() => joinsAs.setBase(choice.name)}
            >
              {choice.label}
            </Radio>
          ))}
          <Radio
            name={group}
            checked={joinsAs.base === null}
            onPick={() => joinsAs.setBase(null)}
          >
            {WORDS.noBaseRole}
          </Radio>
        </div>
      ) : null}
      {roles.extras.length > 0 ? (
        <div className="fr:flex fr:flex-col fr:gap-3">
          <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text-muted">
            {WORDS.inviteRoles}
          </p>
          {/* The same list as a member's Roles: a find line past eight. */}
          <RoleToggleList
            label={WORDS.inviteRoles}
            pending={NONE_PENDING}
            rows={roles.extras.map((choice) => ({
              id: choice.id,
              name: choice.label,
              held: joinsAs.extras.includes(choice.name),
            }))}
            onToggle={(id) => {
              const choice = roles.extras.find((each) => each.id === id);
              if (choice) {
                joinsAs.toggle(choice.name, !joinsAs.extras.includes(choice.name));
              }
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
