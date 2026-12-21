import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import {
  chapterLinkExpiryLabel,
  DIRECTORY_WORDS as WORDS,
  useChapterLinkPicker,
  useChapterLinks,
  useCreateChapterLink,
  useEmailInvites,
  useInviteRoleChoices,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  dedupeEmails,
  isInviteEmail,
  MAX_INVITE_EMAILS,
  splitAddresses,
} from "@repo/validation";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { TextField } from "../ui/field";
import { PickerList, PickerPill } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";

/**
 * Inviting, on the phone (R15Directory's "Inviting"; the Invited list's
 * "+"), web's `frapp/directory/invite-dialog.tsx` in a sheet. Addresses
 * become chips as they are typed or pasted (a space, a comma or Return
 * ends one); one that is not an address turns red and Send waits, saying
 * why. The role it joins at sits beside Send ("As New Member"), from the
 * roles the viewer may invite into: pressed, the sheet shows the roles in
 * its place and a pick comes back. Under it, the other way in: the
 * chapter's link for that role, with when it stops working and Copy link,
 * or Make a link when the role has none, which copies the link it makes. The
 * button itself says Copied or Couldn't copy (#8554). Nobody is ever handed a
 * token (rulebook § 4).
 */
export function InviteSheet({
  open,
  onClose,
  chapterName,
}: {
  open: boolean;
  onClose: () => void;
  chapterName: string | null;
}) {
  const [emails, setEmails] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [pickingRole, setPickingRole] = useState(false);
  const roles = useInviteRoleChoices();
  const [role, setRole] = useState<string | null>(null);
  const picked =
    role && roles.choices.some((choice) => choice.name === role)
      ? role
      : (roles.defaultRole ?? null);
  const send = useEmailInvites();
  const linksRead = useChapterLinks({ enabled: open });
  const links = useChapterLinkPicker(linksRead.data, roles);
  const makeLink = useCreateChapterLink();
  const copying = useCopying();
  const link =
    links.links.find(
      (entry) => entry.role === picked && entry.status === "pending",
    ) ?? null;

  const take = (words: string) => {
    const parts = splitAddresses(words);
    if (parts.length === 0) return;
    setEmails((current) =>
      // Kept whole, never cut: past the cap Send waits and says so.
      dedupeEmails([...current, ...parts]),
    );
  };
  const onType = (next: string) => {
    // A space, a comma or a paste of several ends the addresses before it.
    if (/[\s,;]/.test(next)) {
      const last = next.split(/[\s,;]+/).pop() ?? "";
      take(next.slice(0, next.length - last.length));
      setTyped(last);
    } else {
      setTyped(next);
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
            : null;
  // What Send waits for that is worth saying out loud: an unfinished
  // address, or more than the cap.
  const loud = bad.length > 0 || all.length > MAX_INVITE_EMAILS;
  const roleLabel = picked ? links.label(picked) : "";

  const close = () => {
    setEmails([]);
    setTyped("");
    setPickingRole(false);
    onClose();
  };
  const submit = () => {
    if (unmet || !picked) return;
    send.mutate(
      { role: picked, emails: all },
      {
        onSuccess: (answer) => {
          const missed = answer.failed.length;
          const made = all.length - missed;
          toast({
            line:
              missed > 0
                ? `${WORDS.sent(made)}. ${WORDS.someNotSent(missed)}`
                : WORDS.sent(made),
            track: "invite-sheet: sent",
          });
          close();
        },
        onError: (error) =>
          toast({ line: toastLine(WORDS.sendFailed, errorCopy(error)) }),
      },
    );
  };
  // The phone's own share sheet for the link, beside Copy (#7898 row 12).
  const shareLink = () => {
    if (!link) return;
    void Share.share({ message: webJoinUrl(link.token) }).catch(
      () => undefined,
    );
  };
  const copyLink = (of: { id: string; token: string }, target: string) =>
    void copying.copy(of.id, () => webJoinUrl(of.token), target);

  return (
    <Sheet
      // The role list scrolls itself; the invite around it scrolls here.
      track="invite-sheet: as role"
      scrolls={!pickingRole}
      // The role list's rows carry the sheet's edge themselves.
      edge={pickingRole ? "flush" : "inset"}
      open={open}
      onClose={close}
      changed={emails.length > 0 || typed.trim().length > 0}
      // Picking the role is a step inside the invite: its way back is the
      // link under the title, and a Cancel beside "As Member" would read as
      // leaving the step while closing the whole invite.
      cancel={!pickingRole}
      commit={
        pickingRole
          ? undefined
          : {
              label: WORDS.send(bad.length === 0 ? all.length : 0),
              track: "invite-sheet: send",
              unmet,
              pending: send.isPending,
              onPress: submit,
            }
      }
      options={
        pickingRole ? undefined : (
          <PickerPill
            shown={picked ? WORDS.asRole(roleLabel) : null}
            label={WORDS.asRole(roleLabel)}
            held={pickingRole}
            onPress={() => setPickingRole(true)}
          />
        )
      }
      title={
        pickingRole
          ? WORDS.asRole(roleLabel)
          : WORDS.inviteTo(chapterName ?? WORDS.title)
      }
    >
      {pickingRole ? (
        <>
          <View style={styles.inset}>
            <LinkButton
              track="invite-sheet: invite to"
              size="meta"
              label={WORDS.inviteTo(chapterName ?? WORDS.title)}
              onPress={() => setPickingRole(false)}
            />
          </View>
          <PickerList
            value={picked}
            options={roles.choices.map((choice) => ({
              value: choice.name,
              label: choice.label,
            }))}
            onPick={(next) => {
              setRole(next);
              setPickingRole(false);
            }}
          />
        </>
      ) : (
        <View style={styles.body}>
          {emails.length > 0 ? (
            <View style={styles.chips}>
              {emails.map((email) => (
                <Chip
                  key={email}
                  label={email}
                  wrong={!isInviteEmail(email)}
                  onRemove={() =>
                    setEmails((current) => current.filter((e) => e !== email))
                  }
                  removeLabel={WORDS.removeAddress(email)}
                />
              ))}
            </View>
          ) : null}
          <TextField
            accessibilityLabel={WORDS.inviteAddresses}
            placeholder={emails.length === 0 ? WORDS.inviteAddressesHint : ""}
            value={typed}
            onChangeText={onType}
            onSubmitEditing={() => {
              take(typed);
              setTyped("");
            }}
            onBlur={() => {
              if (typed.trim()) {
                take(typed);
                setTyped("");
              }
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            submitBehavior="submit"
          />
          {loud ? (
            <Text style={styles.bad} accessibilityRole="alert">
              {unmet}
            </Text>
          ) : null}
          <View style={styles.link}>
            <View style={styles.fill}>
              <Text style={styles.linkTitle}>{WORDS.linkTitle}</Text>
              {link ? (
                <Text style={styles.linkLine} numberOfLines={2}>
                  {WORDS.linkLine(roleLabel, chapterLinkExpiryLabel(link))}
                </Text>
              ) : null}
            </View>
            {link ? (
              <>
                <CopyWordsButton
                  label={WORDS.copyLink}
                  shown={copying.shownFor(link.id)}
                  onCopy={() => copyLink(link, "Copy link")}
                />
                <IconButton
                  size="base"
                  symbol="share"
                  label={WORDS.share}
                  onPress={shareLink}
                />
              </>
            ) : (
              <Button
                size="base"
                variant="quiet"
                label={WORDS.makeLink}
                pending={makeLink.isPending}
                unmet={picked ? null : WORDS.addAddressFirst}
                onPress={() =>
                  makeLink.mutate(picked ? { role: picked } : undefined, {
                    onSuccess: (made) => copyLink(made, "Make a link"),
                    onError: (error) =>
                      toast({
                        line: toastLine(WORDS.makeLinkFailed, errorCopy(error)),
                      }),
                  })
                }
              />
            )}
          </View>
        </View>
      )}
    </Sheet>
  );
}

/** The share button's name: an icon says Share (rulebook § 4). */

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
  body: { gap: space[3], paddingBottom: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  bad: { ...text("meta"), color: color.bad },
  fill: { flex: 1 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingTop: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  linkTitle: { ...text("label", "semibold"), color: color.text },
  linkLine: { ...text("meta"), color: color.textMuted },
});
