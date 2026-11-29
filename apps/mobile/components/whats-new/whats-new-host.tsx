import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  useAccountWhatsNewSeen,
  useCurrentUser,
  useRecordWhatsNewSeen,
} from "@repo/hooks";
import {
  RELEASE_NOTES,
  accountHasSeenNewest,
  decideWhatsNew,
  formatReleaseNoteDate,
  releaseNoteChangesByDate,
  type ReleaseNote,
  whatsNewPreview,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import {
  SheetBackToClose,
  SheetGrabber,
  SHEET_STACK_BEHAVIOR,
  SheetScrim,
  TallSheetHeader,
  useSheetBackgroundStyle,
  useSheetClose,
  useTallSheetProps,
} from "@/components/sheet-scaffold";
import { SectionHeader } from "@/components/list-section";
import { ReleaseNoteChangeCard } from "@/components/whats-new/release-note-change-card";
import { useChapterBranding } from "@/lib/chapter-branding";
import { isWelcomeDueForMember } from "@/lib/onboarding/welcome-due";
import { typeRole, useFrappTheme } from "@/lib/theme";
import {
  clearWhatsNewQuiet,
  markWhatsNewQuiet,
  markWhatsNewRead,
  readWhatsNewSeen,
  recordWhatsNewSeen,
  startWhatsNewBootRead,
} from "@/lib/whats-new";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";

/**
 * Opens What's new by itself, once, after an update brings a new entry or new
 * lines in the newest one (`decideWhatsNew` in `@repo/validation` is the rule). Mounted in the
 * tab layout, so it never runs during onboarding, which lives in the auth
 * group, and it sits out any launch the welcome card is due on
 * (`lib/onboarding/welcome-due.ts`).
 *
 * A tall sheet over whatever is on screen (the chat home, or the channel the
 * launch jumped into), with the X pinned in its header
 * (`spec/ui/design-system/components.md` § Surface size). It also closes by a
 * swipe, Android back and VoiceOver's escape. It glances at what this phone
 * hasn't shown: the first few changes as cards under their dates
 * (`whatsNewPreview`, the same cards the screen draws, the phone's own and
 * the latest update's first) and See all updates, which opens Settings → What's
 * new, the one full list (#5571: one surface, not the same content twice;
 * web's dialog does the same).
 *
 * The entry is recorded as seen once the sheet has been asked to present, so
 * a member who kills the app with it open isn't shown it again, and a sheet
 * that never presented burns nothing. The account records it too (#4043): a
 * phone whose account has already seen the entry it would open, because
 * another device showed it, doesn't open the sheet; it records the entry and
 * marks Settings → What's new until that screen is opened. It waits for the
 * account's answer (`useAccountWhatsNewSeen`, a few seconds at most) and goes
 * by its own marker without one.
 */

/** Long enough for the launch jump into the last channel to finish sliding. */
export const WHATS_NEW_OPEN_DELAY_MS = 800;

export function WhatsNewHost() {
  const sheet = useRef<BottomSheetModal>(null);
  const closeSheet = useSheetClose(sheet);
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const backgroundStyle = useSheetBackgroundStyle();
  const tallSheet = useTallSheetProps();
  const router = useRouter();
  const { accent } = useChapterBranding();
  const fresh = useFreshReleaseLines();
  const userQuery = useCurrentUser();
  const userId = (userQuery.data as { id?: string } | undefined)?.id ?? null;
  const account = useAccountWhatsNewSeen({ enabled: userId !== null });
  // Read inside the check without re-running it when the answer changes.
  // Declared before the check's effect, so it has synced when that runs.
  const accountSeen = useRef(account.seen);
  useEffect(() => {
    accountSeen.current = account.seen;
  }, [account.seen]);
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();
  const [shown, setShown] = useState<{
    notes: readonly ReleaseNote[];
    record: string;
  } | null>(null);
  // Once per process: a new entry only arrives with a new bundle.
  const checked = useRef(false);

  useEffect(() => {
    if (!userId || checked.current || !account.settled) return;
    checked.current = true;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      const [existingInstall, seen, welcomeDue] = await Promise.all([
        startWhatsNewBootRead(),
        readWhatsNewSeen(),
        isWelcomeDueForMember(userId),
      ]);
      // A known account that hasn't seen the newest entry backs no quiet mark
      // (another account's, on a shared phone).
      if (
        accountSeen.current !== undefined &&
        !accountHasSeenNewest(RELEASE_NOTES, accountSeen.current)
      ) {
        clearWhatsNewQuiet();
      }
      const decision = decideWhatsNew({
        notes: RELEASE_NOTES,
        seen,
        welcomeDue,
        existingInstall,
      });
      if (decision.show.length === 0) {
        if (decision.record) await recordWhatsNewSeen(decision.record);
        return;
      }
      const record = decision.record;
      if (!record) return;
      if (accountHasSeenNewest(RELEASE_NOTES, accountSeen.current)) {
        await markWhatsNewQuiet(record);
        return;
      }
      timer = setTimeout(() => {
        if (live) setShown({ notes: decision.show, record });
      }, WHATS_NEW_OPEN_DELAY_MS);
    })();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      // Unmounted mid-check (a sign-out, a chapter switch): the next mount
      // checks again, and nothing was recorded for a sheet never shown.
      checked.current = false;
    };
  }, [userId, account.settled]);

  useEffect(() => {
    if (!shown || !sheet.current) return;
    sheet.current.present();
    // Read here now: a quiet mark from an earlier entry goes too.
    void markWhatsNewRead(shown.record);
    recordOnAccount(shown.record);
  }, [shown, recordOnAccount]);

  const preview = whatsNewPreview(shown?.notes ?? [], "phone", fresh);

  return (
    <BottomSheetModal
      ref={sheet}
      {...tallSheet}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
      onDismiss={() => setShown(null)}
    >
      <SheetBackToClose onClose={closeSheet} />
      <BottomSheetScrollView
        onAccessibilityEscape={closeSheet}
        style={styles.scroll}
        contentContainerStyle={styles.body}
        // The X stays pinned while a long list scrolls under it: at full
        // height there is no scrim to tap.
        stickyHeaderIndices={[0]}
      >
        <View style={styles.stickyHeader}>
          <TallSheetHeader title="What's new" onClose={closeSheet} />
        </View>
        {releaseNoteChangesByDate(preview.changes).map((day) => (
          <View key={day.date} style={styles.day}>
            <SectionHeader>{formatReleaseNoteDate(day.date)}</SectionHeader>
            {day.changes.map((change) => (
              <ReleaseNoteChangeCard
                key={change.line}
                line={change.line}
                place={change.place}
                showPlace
              />
            ))}
          </View>
        ))}
        {shown ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => {
              closeSheet();
              router.push("/whats-new");
            }}
            style={styles.seeAll}
            hitSlop={tokens.spacing.sm}
          >
            <Text style={[styles.seeAllText, { color: accent }]}>
              See all updates
            </Text>
          </Pressable>
        ) : null}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    scroll: {
      flex: 1,
    },
    stickyHeader: {
      // Sticky, so it paints the sheet's own fill over the notes passing under.
      backgroundColor: tokens.color.surface.popover,
    },
    body: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
      gap: tokens.spacing.sm,
    },
    day: {
      gap: tokens.spacing.sm,
    },
    // A text link sized to its words (rulebook § 7: no full-width button),
    // tall enough to tap.
    seeAll: {
      alignSelf: "flex-start",
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
    },
    seeAllText: {
      ...typeRole(tokens.typography.role.label),
    },
  });
}
