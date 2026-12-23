"use client";

import { useState, type KeyboardEvent } from "react";
import {
  chapterLinkExpiryLabel,
  DIRECTORY_WORDS as WORDS,
  useChapterLinkPicker,
  useEmailInvites,
  useInviteLink,
  useInviteLinks,
  useInviteRoleChoices,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  RUSH_INVITE_ADDRESS_HINT,
  RUSH_INVITE_LINK_TITLE,
  RUSH_INVITE_ONE_ADDRESS,
  type RushInviteProspect,
} from "@repo/hooks/rush-invite";
import {
  dedupeEmails,
  isInviteEmail,
  MAX_INVITE_EMAILS,
  mintJoinUrl,
  splitAddresses,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import {
  FILLED_FIELD_CLASS,
  FILLED_FOCUS_WITHIN_CLASS,
  FILLED_HOVER_WITHIN_CLASS,
} from "../ui/filled-field";
import { Picker } from "../ui/picker";
import { errorToast, toast } from "../ui/toast";

/**
 * Inviting (R15Directory's "Inviting"; R8Exec's Invite in the header): a
 * short dialog. Addresses become chips as they are typed or pasted; one that
 * is not an address turns red and Send waits, saying why. The role it joins
 * at sits beside Send ("As New Member"), from the roles the viewer may
 * invite into. Under it, the other way in: the chapter's link for that
 * role, with when it stops working and Copy link, or Make a link when the
 * role has none. Nobody is ever handed a token.
 *
 * Opened from a prospect (`prospect`), it starts with the address they signed
 * up with and the chapter's new-member role, and goes to one address. Its
 * link is a single-use one of theirs, so either way the join marks them.
 */
export function InviteDialog({
  open,
  onOpenChange,
  chapterName,
  prospect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapterName: string | null;
  /** Read once, when the dialog mounts. */
  prospect?: RushInviteProspect;
}) {
  const [emails, setEmails] = useState<string[]>(
    prospect?.email ? [prospect.email] : [],
  );
  const [typed, setTyped] = useState("");
  const roles = useInviteRoleChoices();
  const [role, setRole] = useState<string | null>(prospect?.role ?? null);
  const picked =
    role && roles.choices.some((choice) => choice.name === role)
      ? role
      : (roles.defaultRole ?? null);
  const send = useEmailInvites();
  const source = useInviteLinks({ open, prospect });
  const links = useChapterLinkPicker(source.read.data, roles);
  const { link, failed, button } = useInviteLink({
    open,
    role: picked,
    ...source,
    copying: useCopying(open),
    mint: (token) => mintJoinUrl(window.location.origin, token),
    onMakeFailed: (error) =>
      errorToast({ line: failureLine(error, WORDS.makeLinkFailed) }),
  });

  const take = (text: string) => {
    const parts = splitAddresses(text);
    if (parts.length === 0) return;
    setEmails((current) =>
      // Kept whole, never cut: past the cap Send waits and says so.
      dedupeEmails([...current, ...parts]),
    );
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === "," || event.key === " ") {
      if (typed.trim()) {
        event.preventDefault();
        take(typed);
        setTyped("");
      } else if (event.key === "Enter") {
        event.preventDefault();
      }
    } else if (event.key === "Backspace" && !typed && emails.length > 0) {
      setEmails((current) => current.slice(0, -1));
    }
  };

  const all = typed.trim()
    ? dedupeEmails([...emails, ...splitAddresses(typed)])
    : emails;
  const bad = all.filter((email) => !isInviteEmail(email));
  const unmet =
    all.length === 0
      ? WORDS.addAddressFirst
      : bad.length === 1
        ? WORDS.notAnAddress
        : bad.length > 1
          ? WORDS.notAddresses(bad.length)
          : all.length > MAX_INVITE_EMAILS
            ? WORDS.tooManyAddresses(MAX_INVITE_EMAILS)
            : prospect && all.length > 1
              ? RUSH_INVITE_ONE_ADDRESS
              : null;
  // What Send waits for that is worth saying out loud: anything but an
  // empty field.
  const loud = all.length > 0 && unmet !== null;
  const roleLabel = picked ? links.label(picked) : "";

  const close = (next: boolean) => {
    if (!next) {
      setEmails([]);
      setTyped("");
    }
    onOpenChange(next);
  };
  const submit = () => {
    if (unmet || !picked) return;
    send.mutate(
      {
        role: picked,
        emails: all,
        ...(prospect ? { rush_candidate_id: prospect.candidateId } : {}),
      },
      {
        onSuccess: (answer) => {
          const missed = answer.failed.length;
          const made = all.length - missed;
          toast({
            line:
              missed > 0
                ? `${WORDS.sent(made)}. ${WORDS.someNotSent(missed)}`
                : WORDS.sent(made),
            track: "invite-dialog: sent",
          });
          close(false);
        },
        onError: (error) =>
          errorToast({ line: failureLine(error, WORDS.sendFailed) }),
      },
    );
  };

  return (
    <Dialog
      track="invite-dialog: invite to"
      open={open}
      onOpenChange={close}
      changed={
        emails.some((email) => email !== prospect?.email) || typed.trim() !== ""
      }
      busy={send.isPending}
      size="wide"
      title={WORDS.inviteTo(chapterName ?? WORDS.title)}
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <div
          className={cn(
            "fr:flex fr:min-h-control-large fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:px-control-inset fr:py-1.5",
            FILLED_FIELD_CLASS,
            FILLED_HOVER_WITHIN_CLASS,
            FILLED_FOCUS_WITHIN_CLASS,
          )}
        >
          {emails.map((email) => {
            const wrong = !isInviteEmail(email);
            return (
              <Chip
                key={email}
                wrong={wrong}
                onRemove={() =>
                  setEmails((current) => current.filter((e) => e !== email))
                }
                removeLabel={WORDS.removeAddress(email)}
              >
                {email}
              </Chip>
            );
          })}
          <input
            type="email"
            aria-label={WORDS.inviteAddresses}
            placeholder={
              emails.length > 0
                ? ""
                : prospect
                  ? RUSH_INVITE_ADDRESS_HINT
                  : WORDS.inviteAddressesHint
            }
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => {
              if (typed.trim()) {
                take(typed);
                setTyped("");
              }
            }}
            onPaste={(event) => {
              const text = event.clipboardData.getData("text");
              if (splitAddresses(text).length > 1) {
                event.preventDefault();
                take(`${typed} ${text}`);
                setTyped("");
              }
            }}
            className={cn(
              "fr:min-w-0 fr:flex-1 fr:basis-1/3 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:text-text-faint",
            )}
          />
        </div>
        <div className="fr:flex fr:items-center fr:gap-2.5">
          <span
            className={cn(
              "fr:min-w-0 fr:flex-1 fr:truncate fr:text-meta",
              loud ? "fr:text-bad" : "fr:text-text-muted",
            )}
            role={loud ? "alert" : undefined}
          >
            {loud ? unmet : ""}
          </span>
          <Picker
            label={WORDS.asRole(roleLabel)}
            value={picked}
            onChange={setRole}
            options={roles.choices.map((choice) => ({
              value: choice.name,
              label: choice.label,
            }))}
            says={(option) => WORDS.asRole(option.label)}
            align="end"
          />
          <Button
            track="invite-dialog: send"
            variant="main"
            size="small"
            unmet={unmet}
            pending={send.isPending}
            onClick={submit}
          >
            {WORDS.send(bad.length === 0 ? all.length : 0)}
          </Button>
        </div>
        <div className="fr:flex fr:items-center fr:gap-3 fr:border-t fr:border-line fr:pt-4">
          <div className="fr:min-w-0 fr:flex-1">
            <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
              {prospect ? RUSH_INVITE_LINK_TITLE : WORDS.linkTitle}
            </p>
            {link ? (
              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
                {WORDS.linkLine(roleLabel, chapterLinkExpiryLabel(link))}
              </p>
            ) : failed ? (
              <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
                {WORDS.linkLoadFailed}
              </p>
            ) : null}
          </div>
          <CopyWordsButton
            label={button.label}
            track={button.label}
            shown={button.shown}
            pending={button.pending}
            unmet={button.unmet}
            onCopy={button.press}
          />
        </div>
      </div>
    </Dialog>
  );
}
