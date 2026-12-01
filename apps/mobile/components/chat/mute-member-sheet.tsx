import { forwardRef, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BottomSheetModal, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { SignetTokens } from "@repo/theme/signet";
import { useMemberByUserId, useMuteMember, useUnmuteMember } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { CHAT_MUTE_COPY, muteIn } from "@repo/chat-core/chat-mute";
import { CHAT_MUTE_REASON_MAX } from "@repo/validation";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useChapterBranding } from "@/lib/chapter-branding";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetHeader,
  SheetPrimaryButton,
  SheetScrim,
  sheetFieldStyles,
  useSheetBackgroundStyle,
  useSheetClose,
  useSheetTopInset,
  useSheetVisit,
  SHEET_STACK_BEHAVIOR,
} from "@/components/sheet-scaffold";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";
import { Segmented } from "@/components/segmented";

/**
 * Who the sheet is about, by `users.id`, and the channel it opened from: a
 * message's channel, or `null` from the profile, which mutes in all
 * channels.
 */
export interface MuteSheetTarget {
  userId: string;
  name: string;
  channel: { id: string; name: string } | null;
}

/** A field and a button: a fixed detent tall enough with the keyboard up. */
const SNAP_POINTS = ["60%"];

/**
 * Mute a member in one channel or in all channels (#6334,
 * `spec/behavior/chat/README.md` § Mutes), from a message's long-press (both,
 * the message's channel first) or the profile (all channels). The phone half
 * of web's `MuteMemberDialog`, with the same words (`CHAT_MUTE_COPY`): where,
 * an optional reason the member sees and Mute, or Unmute when they're muted
 * there already.
 *
 * It reads the member's profile first, so a member ranked too high is told
 * so here, before anything is sent (`viewer_can_mute`); the server checks
 * again.
 */
export const MuteMemberSheet = forwardRef<
  BottomSheetModal,
  { target: MuteSheetTarget | null }
>(function MuteMemberSheet({ target }, ref) {
  const { tokens } = useFrappTheme();
  const { accent } = useChapterBranding();
  const styles = createStyles(tokens, accent);
  const backgroundStyle = useSheetBackgroundStyle();
  const sheetTopInset = useSheetTopInset();
  const closeSheet = useSheetClose(ref);
  const profile = useMemberByUserId(target?.userId ?? "");
  const mute = useMuteMember();
  const unmute = useUnmuteMember();
  const { onAnimate, markClosed, dismiss, visit, isSameVisit } =
    useSheetVisit(ref);
  const sending = useRef(false);

  const [scope, setScope] = useState<"channel" | "everywhere">("channel");
  const [reason, setReason] = useState("");
  const [focused, setFocused] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Each opening starts fresh, reset while rendering when the target changes.
  const openedKey = target
    ? `${target.userId}:${target.channel?.id ?? "everywhere"}`
    : null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setScope("channel");
    setReason("");
    setFailure(null);
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_mute === true;
  const channel = target?.channel ?? null;
  // Where it points: the message's channel, or all channels (`null`).
  const where = channel && scope === "channel" ? channel : null;
  const channelName = where?.name ?? null;
  const current = muteIn(member?.chat_mutes, where?.id ?? null);
  const pending = mute.isPending || unmute.isPending;

  function run(write: "mute" | "unmute") {
    if (!memberId || !target || !allowed || pending || sending.current) return;
    sending.current = true;
    setFailure(null);
    const sentFrom = visit();
    const settle = {
      onSuccess: () => {
        if (isSameVisit(sentFrom)) dismiss();
      },
      onError: (error: unknown) =>
        setFailure(
          errorCopy(
            error,
            write === "unmute"
              ? CHAT_MUTE_COPY.unmuteFailed
              : CHAT_MUTE_COPY.failed,
            { serverWritesForMembers: true },
          ),
        ),
      onSettled: () => {
        sending.current = false;
      },
    };
    if (write === "unmute") {
      unmute.mutate({ memberId, channelId: where?.id ?? null }, settle);
    } else {
      mute.mutate({ memberId, channelId: where?.id ?? null, reason }, settle);
    }
  }

  return (
    <BottomSheetModal
      ref={ref}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      topInset={sheetTopInset}
      snapPoints={SNAP_POINTS}
      enableDynamicSizing={false}
      keyboardBehavior="interactive"
      backgroundStyle={backgroundStyle}
      backdropComponent={SheetScrim}
      handleComponent={SheetGrabber}
      onAnimate={onAnimate}
      onDismiss={markClosed}
    >
      <SheetBackToClose onClose={closeSheet} />
      <BottomSheetScrollView
        onAccessibilityEscape={closeSheet}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <SheetHeader
          title={CHAT_MUTE_COPY.title(target?.name ?? "", channelName)}
          onCancel={dismiss}
        />
        <Text style={styles.note}>{CHAT_MUTE_COPY.effect(channelName)}</Text>

        {channel ? (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{CHAT_MUTE_COPY.where}</Text>
            <Segmented
              options={[
                { value: "channel" as const, label: `#${channel.name}` },
                {
                  value: "everywhere" as const,
                  label: CHAT_MUTE_COPY.everywhere,
                },
              ]}
              value={scope}
              onChange={setScope}
              accessibilityLabel={CHAT_MUTE_COPY.where}
              disabled={pending}
              dense
            />
          </View>
        ) : null}

        {current ? (
          <Text style={styles.running}>
            {CHAT_MUTE_COPY.mutedIn(channelName, current.reason)}
          </Text>
        ) : null}

        {member && !allowed ? (
          <Text accessibilityRole="alert" style={styles.note}>
            {CHAT_MUTE_COPY.outOfReach}
          </Text>
        ) : current ? null : (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{CHAT_MUTE_COPY.reason}</Text>
            <BottomSheetTextInput
              value={reason}
              onChangeText={setReason}
              editable={!pending && !!member}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              maxLength={CHAT_MUTE_REASON_MAX}
              placeholder={CHAT_MUTE_COPY.reasonPlaceholder}
              placeholderTextColor={tokens.color.text.muted}
              accessibilityLabel={CHAT_MUTE_COPY.reason}
              style={[styles.field, focused ? styles.fieldFocused : null]}
            />
          </View>
        )}

        {failure ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {failure}
          </Text>
        ) : null}

        {allowed ? (
          <SheetPrimaryButton
            label={
              current
                ? CHAT_MUTE_COPY.unmute(channelName)
                : CHAT_MUTE_COPY.commit
            }
            onPress={() => run(current ? "unmute" : "mute")}
            disabled={pending}
            accent={accent}
            onAccent={tokens.color.gold.onHouse}
          />
        ) : null}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
});

function createStyles(tokens: SignetTokens, accent: string) {
  const fieldStyles = sheetFieldStyles(tokens, accent);
  return StyleSheet.create({
    body: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
      gap: tokens.spacing.lg,
    },
    fieldGroup: {
      gap: tokens.spacing.sm,
    },
    label: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.mutedForeground,
    },
    field: fieldStyles.field,
    fieldFocused: fieldStyles.fieldFocused,
    note: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    running: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.foreground,
    },
    error: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
    },
  });
}
