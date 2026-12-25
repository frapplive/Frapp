import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import {
  DIRECTORY_WORDS as WORDS,
  useInviteDraft,
  type useInviteJoinsAs,
  type useInviteRoleChoices,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  RUSH_INVITE_ADDRESS_HINT,
  type RushInviteProspect,
} from "@repo/hooks/rush-invite";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, space, text } from "@repo/theme/phone";
import { IconButton } from "../ui/button";
import { Radio } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";
import { errorToast, toast } from "../ui/toast";
import { ToField } from "../ui/to-field";
import { RoleTicks, roleTicksFind } from "./role-ticks";

/**
 * Inviting, on the phone (#8315; web's `frapp/directory/invite-dialog.tsx`
 * in a sheet). Two things to fill in, and two ways to send them, as Slack's
 * invite lays them out:
 *
 * - To: addresses become chips as they are typed or pasted (a space, a comma
 *   or Return ends one); one that is not an address turns red and Send
 *   waits, saying why.
 * - Joins as: a dropdown drawn as a button, which opens the roles in the
 *   sheet's place: one base role or none, and any other roles as ticks
 *   (Paul, 2026-12-19: "select multiple roles if desired").
 * - At the foot, Send, the sheet's one commit, saying how many go ("Send 3
 *   invites"), and beside it the chapter's link that grants those same roles:
 *   Copy the link and Share, with when it stops working over them, or Make a
 *   link when no link grants them, which copies the link it makes. The button
 *   itself says Copied or Couldn't copy (#8554). Nobody is ever handed a
 *   token (rulebook § 4).
 *
 * Asked for from a prospect, it opens with their address and the chapter's
 * new-member role, and goes to that one address. Its link is a single-use one
 * of theirs, and the line over the buttons says so, so either way the join
 * marks them.
 */
export function InviteSheet({
  open,
  onClose,
  chapterName,
  prospect,
}: {
  open: boolean;
  onClose: () => void;
  chapterName: string | null;
  /** Who it is for, when it was asked for from their page. */
  prospect?: RushInviteProspect;
}) {
  const draft = useInviteDraft({
    open,
    prospect,
    copying: useCopying(open),
    mint: webJoinUrl,
    onMakeFailed: (error) =>
      errorToast({ line: failureLine(error, WORDS.makeLinkFailed) }),
  });
  const [pickingRoles, setPickingRoles] = useState(false);
  const { joinsAs, link } = draft;
  const title = WORDS.inviteTo(chapterName ?? WORDS.title);

  const onType = (next: string) => {
    // A space, a comma or a paste of several ends the addresses before it.
    if (/[\s,;]/.test(next)) {
      const last = next.split(/[\s,;]+/).pop() ?? "";
      draft.take(next.slice(0, next.length - last.length));
      draft.setTyped(last);
    } else {
      draft.setTyped(next);
    }
  };
  const close = () => {
    draft.reset();
    setPickingRoles(false);
    onClose();
  };
  const submit = () =>
    draft.send(
      (line) => {
        toast({ line, track: "invite-sheet: sent" });
        close();
      },
      (error) => errorToast({ line: failureLine(error, WORDS.sendFailed) }),
    );
  // The phone's own share sheet for the link, beside Copy (#7898 row 12).
  const shareLink = () => {
    if (!link) return;
    void Share.share({ message: webJoinUrl(link.token) }).catch(
      () => undefined,
    );
  };

  return (
    <Sheet
      track="invite-sheet: invite"
      open={open}
      onClose={close}
      changed={draft.changed}
      // Picking the roles is a step inside the invite: the arrow in the head
      // and Done lead back to it, and a Cancel there would read as leaving
      // the step while closing the whole invite.
      cancel={!pickingRoles}
      onStepBack={pickingRoles ? () => setPickingRoles(false) : undefined}
      options={
        pickingRoles ? undefined : (
          <>
            <CopyWordsButton
              size="large"
              label={draft.linkButton.label}
              track={draft.linkButton.label}
              shown={draft.linkButton.shown}
              pending={draft.linkButton.pending}
              unmet={draft.linkButton.unmet}
              onCopy={draft.linkButton.press}
            />
            {link ? (
              <IconButton
                surface="filled"
                symbol="share"
                label={WORDS.share}
                onPress={shareLink}
              />
            ) : null}
          </>
        )
      }
      commit={
        pickingRoles
          ? {
              label: WORDS.done,
              track: "invite-sheet: roles done",
              onPress: () => setPickingRoles(false),
            }
          : {
              label: WORDS.send,
              track: "invite-sheet: send",
              unmet: draft.unmet,
              pending: draft.sending,
              onPress: submit,
            }
      }
      title={pickingRoles ? WORDS.joinsAs : title}
      // Past eight roles the list has a find line, and a sheet that shrank
      // to each search's rows would jump under the finger.
      height={
        pickingRoles && roleTicksFind(draft.roles.extras.length)
          ? "tall"
          : "fit"
      }
    >
      {pickingRoles ? (
        <View style={styles.body}>
          <JoinsAsList roles={draft.roles} joinsAs={joinsAs} />
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.to}>
            <ToField
              label={WORDS.to}
              inputLabel={WORDS.inviteAddresses}
              chips={draft.emails.map((email) => (
                <Chip
                  key={email}
                  label={email}
                  wrong={draft.wrong(email)}
                  onRemove={() => draft.remove(email)}
                  removeLabel={WORDS.removeAddress(email)}
                />
              ))}
              placeholder={
                draft.emails.length > 0
                  ? ""
                  : prospect
                    ? RUSH_INVITE_ADDRESS_HINT
                    : WORDS.inviteAddressesHint
              }
              // A prospect's invite goes to one address: once it has one,
              // there is nothing left to type.
              editable={draft.takesMore}
              value={draft.typed}
              onChangeText={onType}
              onBackspaceEmpty={draft.dropLast}
              onSubmitEditing={draft.takeTyped}
              onBlur={draft.takeTyped}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              submitBehavior="submit"
            />
            {draft.loud ? (
              <Text style={styles.bad} accessibilityRole="alert">
                {draft.loud}
              </Text>
            ) : null}
          </View>
          <View style={styles.section}>
            <SectionHeader title={WORDS.joinsAs} />
            <Group>
              <Row
                track="invite-sheet: joins as"
                title={joinsAs.summary}
                wrap
                onOpen={() => setPickingRoles(true)}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
              />
            </Group>
          </View>
          {draft.aboutLink ? (
            <Text style={styles.link}>{draft.aboutLink}</Text>
          ) : draft.linkFailed ? (
            <Text style={[styles.link, styles.bad]} accessibilityRole="alert">
              {WORDS.linkLoadFailed}
            </Text>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

/**
 * The roles a new member joins with: the base role as one answer of several
 * (or none), then every other role the viewer may invite into as a tick,
 * which narrows past eight as every role list does (`RoleTicks`).
 */
function JoinsAsList({
  roles,
  joinsAs,
}: {
  roles: ReturnType<typeof useInviteRoleChoices>;
  joinsAs: ReturnType<typeof useInviteJoinsAs>;
}) {
  return (
    <>
      {roles.bases.length > 0 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={WORDS.joinsAs}>
          {roles.bases.map((choice) => (
            <Radio
              key={choice.id}
              track="Invite: base role"
              checked={joinsAs.base === choice.name}
              onPick={() => joinsAs.setBase(choice.name)}
            >
              {choice.label}
            </Radio>
          ))}
          <Radio
            checked={joinsAs.base === null}
            onPick={() => joinsAs.setBase(null)}
          >
            {WORDS.noneOfThese}
          </Radio>
        </View>
      ) : null}
      {roles.extras.length > 0 ? (
        <View style={styles.group}>
          {roles.bases.length > 0 ? (
            <SectionHeader title={WORDS.otherRoles} />
          ) : null}
          <RoleTicks
            rows={roles.extras.map((choice) => ({
              id: choice.id,
              name: choice.label,
              held: joinsAs.extras.includes(choice.name),
              disabled: false,
            }))}
            onToggle={(row, next) => {
              const choice = roles.extras.find((each) => each.id === row.id);
              if (choice) joinsAs.toggle(choice.name, next);
            }}
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5], paddingBottom: space[2] },
  to: { gap: space[2] },
  bad: { ...text("meta"), color: color.bad },
  section: { gap: space[1] },
  group: { gap: space[1] },
  // Centred, as the buttons right under it are.
  link: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
