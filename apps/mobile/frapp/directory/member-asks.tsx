import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS, type Directory } from "@repo/hooks";
import {
  useLiftTimeoutAsk,
  useUnblockAsk,
  useUnmuteAsk,
} from "@repo/hooks/ask-first";
import {
  useEditMemberName,
  useMemberPage,
  useRemoveMemberAsk,
} from "@repo/hooks/member-page";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { ADJUST_WORDS } from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { space } from "@repo/theme/phone";
import {
  AskFirst,
  BlockDialog,
  MuteSheet,
  TimeOutSheet,
} from "../chat/moderation-sheets";
import { AdjustSheet } from "../settings/points-tools";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Field, TextField } from "@repo/ui/phone/field";
import { MemberRolesSheet } from "./member-roles-sheet";
import { MEMBER_SAY } from "./member-say";

/**
 * Everything a member's "..." asks, one at a time (`MemberAsk`): their roles,
 * their name and year, their points, the moderation (chat's own forms,
 * `chat/moderation-sheets.tsx`; #7529), and taking them out of the chapter.
 */
export function MemberAsks({
  page,
  userId,
  dir,
  onRemoved,
}: {
  page: ReturnType<typeof useMemberPage>;
  userId: string;
  dir: Directory;
  /** They aren't in the chapter any more. */
  onRemoved: () => void;
}) {
  const words = usePointWords();
  const { profile, name, member, asking, setAsking, unmuting } = page;
  const target = { userId, name };
  const askedFor = (what: typeof asking) => (asking === what ? target : null);
  const close = () => setAsking(null);
  // Lift timeout, Unmute and Unblock ask first (#7529): their words and
  // writes are `@repo/hooks/ask-first`'s, shown in chat's `AskFirst`.
  const memberId = profile?.id ?? null;
  const lift = useLiftTimeoutAsk(askedFor("liftTimeout"), memberId);
  const unmute = useUnmuteAsk(
    unmuting && {
      ...target,
      channel: { id: unmuting.channelId, name: unmuting.channelName },
    },
    memberId,
  );
  const unblock = useUnblockAsk(askedFor("unblock"));
  return (
    <>
      {profile && member ? (
        <>
          <EditNameDialog
            open={asking === "edit"}
            onClose={close}
            memberId={profile.id}
            name={profile.display_name}
            year={profile.graduation_year}
          />
          <MemberRolesSheet
            open={asking === "role"}
            onClose={close}
            memberId={profile.id}
            userId={userId}
            name={name}
            dir={dir}
            held={member.role_ids ?? []}
          />
          {asking === "adjust" ? (
            <AdjustSheet
              member={userId}
              title={ADJUST_WORDS.titleFor(name, words)}
              onClose={close}
            />
          ) : null}
          <RemoveDialog
            open={asking === "remove"}
            onClose={close}
            memberId={profile.id}
            name={name}
            chapterName={dir.chapterName ?? WORDS.title}
            onRemoved={onRemoved}
          />
          <TimeOutSheet target={askedFor("timeOut")} onClose={close} />
          <AskFirst open={asking === "liftTimeout"} onClose={close} {...lift} />
          <MuteSheet
            target={
              asking === "muteEverywhere" ? { ...target, channel: null } : null
            }
            onClose={close}
          />
          <AskFirst
            open={unmuting !== null}
            onClose={() => page.setUnmuting(null)}
            {...unmute}
          />
        </>
      ) : null}
      <BlockDialog target={askedFor("block")} onClose={close} />
      <AskFirst open={asking === "unblock"} onClose={close} {...unblock} />
    </>
  );
}

/** Edit name and year (R15Directory's officer "..."): a short dialog, saved on Save. */
function EditNameDialog({
  open,
  onClose,
  memberId,
  name,
  year,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  name: string;
  year: number | null;
}) {
  const edit = useEditMemberName({
    open,
    close: onClose,
    memberId,
    name,
    year,
    say: MEMBER_SAY,
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORDS.editNameAndYear}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="main"
            label={WORDS.save}
            pending={edit.pending}
            onPress={edit.submit}
          />
        </>
      }
    >
      <View style={styles.fields}>
        <Field label={WORDS.nameLabel} error={edit.nameError}>
          <TextField value={edit.draftName} onChangeText={edit.setDraftName} />
        </Field>
        <Field label={WORDS.yearLabel} error={edit.yearError}>
          <TextField
            value={edit.draftYear}
            onChangeText={edit.setDraftYear}
            keyboardType="number-pad"
          />
        </Field>
      </View>
    </Dialog>
  );
}

/** Removing a member: asked, because it can't be undone from here (R15Directory). */
function RemoveDialog({
  open,
  onClose,
  memberId,
  name,
  chapterName,
  onRemoved,
}: {
  open: boolean;
  onClose: () => void;
  memberId: string;
  name: string;
  chapterName: string;
  onRemoved: () => void;
}) {
  const ask = useRemoveMemberAsk({
    memberId,
    name,
    close: onClose,
    onRemoved,
    say: MEMBER_SAY,
  });
  return (
    <Dialog
      track="member-asks: remove title"
      open={open}
      onClose={onClose}
      title={WORDS.removeTitle(name, chapterName)}
      line={REMOVE_CONFIRM_BODY}
      actions={
        <>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button
            variant="danger"
            label={WORDS.remove}
            pending={ask.pending}
            onPress={ask.remove}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  fields: { gap: space[4] },
});
