import { useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  DIRECTORY_WORDS as WORDS,
  useInviteDraft,
  type useInviteJoinsAs,
  type useInviteRoleChoices,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Radio } from "../ui/checkbox";
import { Chip } from "../ui/chip";
import { Field, TextField } from "../ui/field";
import { PickerPill } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";
import { RoleTicks } from "./role-ticks";

/**
 * Inviting, on the phone (#8315; web's `frapp/directory/invite-dialog.tsx`
 * in a sheet). Three things, top to bottom, as Slack's and Notion's invite
 * sheets lay them out:
 *
 * - To: addresses become chips as they are typed or pasted (a space, a comma
 *   or Return ends one); one that is not an address turns red and Send
 *   waits, saying why.
 * - Joins as: a dropdown drawn as a button, which opens the roles in the
 *   sheet's place: one base role or none, and any other roles as ticks
 *   (Paul, 2026-12-19: "select multiple roles if desired").
 * - Or share a link: the chapter's link that grants those same roles, with
 *   when it stops working, Copy and Share as round grey buttons, or Make a
 *   link when no link grants them. Nobody is ever handed a token
 *   (rulebook § 4).
 *
 * Send is the sheet's one commit, saying how many go ("Send 3 invites").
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
  const draft = useInviteDraft({ open });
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
        toast({ line });
        close();
      },
      (error) => toast({ line: toastLine(WORDS.sendFailed, errorCopy(error)) }),
    );
  // The phone's own share sheet for the link, beside Copy (#7898 row 12).
  const shareLink = () => {
    if (!link) return;
    void Share.share({ message: webJoinUrl(link.token) }).catch(
      () => undefined,
    );
  };
  const copyLink = () => {
    if (!link) return;
    Clipboard.setStringAsync(webJoinUrl(link.token)).then(
      () => toast({ line: WORDS.linkCopied }),
      () => toast({ line: WORDS.copyLinkFailed }),
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      changed={draft.changed}
      commit={
        pickingRoles
          ? undefined
          : {
              label: draft.sendLabel,
              unmet: draft.unmet,
              pending: draft.sending,
              onPress: submit,
            }
      }
      title={pickingRoles ? WORDS.joinsAs : title}
    >
      {pickingRoles ? (
        <View style={styles.body}>
          <LinkButton
            size="meta"
            label={title}
            onPress={() => setPickingRoles(false)}
          />
          <JoinsAsList roles={draft.roles} joinsAs={joinsAs} />
        </View>
      ) : (
        <View style={styles.body}>
          <Field label={WORDS.to}>
            <View style={styles.to}>
              {draft.emails.length > 0 ? (
                <View style={styles.chips}>
                  {draft.emails.map((email) => (
                    <Chip
                      key={email}
                      label={email}
                      wrong={draft.wrong(email)}
                      onRemove={() => draft.remove(email)}
                      removeLabel={WORDS.removeAddress(email)}
                    />
                  ))}
                </View>
              ) : null}
              <TextField
                accessibilityLabel={WORDS.inviteAddresses}
                placeholder={
                  draft.emails.length === 0 ? WORDS.inviteAddressesHint : ""
                }
                value={draft.typed}
                onChangeText={onType}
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
          </Field>
          <Field label={WORDS.joinsAs}>
            <PickerPill
              shown={joinsAs.summary}
              held={pickingRoles}
              onPress={() => setPickingRoles(true)}
            />
          </Field>
          <View style={styles.link}>
            <Text style={styles.heading}>{WORDS.orShareLink}</Text>
            <View style={styles.linkRow}>
              <View style={styles.fill}>
                <Text style={styles.linkTitle}>{WORDS.linkTitle}</Text>
                {draft.linkLine ? (
                  <Text style={styles.linkLine}>{draft.linkLine}</Text>
                ) : null}
              </View>
              {link ? (
                <>
                  <IconButton
                    surface="filled"
                    symbol="copy"
                    label={WORDS.copyLink}
                    onPress={copyLink}
                  />
                  <IconButton
                    surface="filled"
                    symbol="share"
                    label={WORDS.share}
                    onPress={shareLink}
                  />
                </>
              ) : (
                <Button
                  variant="quiet"
                  label={WORDS.makeLink}
                  pending={draft.makingLink}
                  onPress={() =>
                    draft.makeLink((error) =>
                      toast({
                        line: toastLine(WORDS.makeLinkFailed, errorCopy(error)),
                      }),
                    )
                  }
                />
              )}
            </View>
          </View>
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
        <View style={styles.group}>
          <Text style={styles.heading}>{WORDS.baseRole}</Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={WORDS.baseRole}
          >
            {roles.bases.map((choice) => (
              <Radio
                key={choice.id}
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
              {WORDS.noBaseRole}
            </Radio>
          </View>
        </View>
      ) : null}
      {roles.extras.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.heading}>{WORDS.inviteRoles}</Text>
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
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  bad: { ...text("meta"), color: color.bad },
  group: { gap: space[1] },
  heading: { ...text("label", "semibold"), color: color.textMuted },
  link: {
    gap: space[3],
    paddingTop: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  linkRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fill: { flex: 1, gap: space[0.5] },
  linkTitle: { ...text("label", "semibold"), color: color.text },
  linkLine: { ...text("meta"), color: color.textMuted },
});
