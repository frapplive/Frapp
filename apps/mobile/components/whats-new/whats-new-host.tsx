import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useNewFrappPreview } from "@repo/hooks";
import {
  formatReleaseNoteDate,
  releaseNoteChangesByDate,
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
import { isNewFrappPath } from "@/components/new-frapp-row";
import { ReleaseNoteChangeCard } from "@/components/whats-new/release-note-change-card";
import { useChapterBranding } from "@/lib/chapter-branding";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useWhatsNewDecision } from "@/lib/whats-new-decision";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";

export { WHATS_NEW_OPEN_DELAY_MS } from "@/lib/whats-new-decision";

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
 * by its own marker without one. The decision is shared with the new Frapp's
 * host (`lib/whats-new-decision.ts`); under the new Frapp's routes this one
 * sits out (#6697).
 */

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
  // This layout stays mounted under the new Frapp's routes, whose shell
  // opens What's new in its own look (`frapp/shell/whats-new-host.tsx`):
  // there this one doesn't check at all. Nor does it while the preview
  // switch is being read or is on: a switched-on account's launch moves into
  // the new Frapp, which shows the entry there (#6697). A failed read
  // counts as off here; the launch then goes by the phone's memory of the
  // look (#8023), and if that opens the new Frapp, its shell shows the entry.
  const inNewFrapp = isNewFrappPath(usePathname());
  const newFrapp = useNewFrappPreview();
  const previewHolds = newFrapp.isPending || newFrapp.data?.on === true;
  const { shown, presented, close } = useWhatsNewDecision({
    enabled: !inNewFrapp && !previewHolds,
  });

  useEffect(() => {
    if (!shown || !sheet.current) return;
    sheet.current.present();
    presented();
  }, [shown, presented]);

  const preview = whatsNewPreview(shown?.notes ?? [], "phone", fresh);

  return (
    <BottomSheetModal
      ref={sheet}
      {...tallSheet}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
      onDismiss={close}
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
