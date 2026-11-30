import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, View } from "react-native";
import { MINUTES_EMPTY_COPY, NEW_ACTION_LABELS } from "@repo/validation";
import { InlineNote } from "@/components/inline-note";
import { LEAD_TILE_GLYPH } from "@/components/lead-tile";
import { MinutesGlyph } from "@/components/more/more-glyphs";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { useMeetingQuickActions } from "@/components/quick-actions/meeting-actions";
import { EMPTY_STATE_HUE } from "@/lib/more/destination-hue";
import { QUICK_ACTION_HINTS } from "@/lib/quick-actions";

/** How long a line from the New minutes flow stays, as the +'s notice does. */
const NOTICE_MS = 4000;

/**
 * Documents opened on the Minutes file type with no minutes posted yet
 * (#6281, the part of #5574 its PR left out): the minutes glyph on a tile in
 * Minutes' hue, what will be filed here, and New minutes for a member who
 * can start them.
 *
 * New minutes is the +'s own (`useMeetingQuickActions`): the same gate (the
 * meetings module on and `meetings:record`, the check `POST /v1/meetings`
 * makes), the same meeting picked for them and the same sheets, so starting
 * minutes from here is no different from starting them from the +.
 * Everyone else reads the title and the line with no button.
 *
 * The screen calls this once and draws `sheets` at its root, so a sheet that
 * is open, or asked for while the calendar loads, outlives the empty state:
 * a refetch that brings in a row swaps the empty state for the list without
 * taking the sheet (or the AI question over it) away.
 *
 * What the + would say above its bar (a calendar that didn't load, a start
 * the server refused) shows as one line under the block for a few seconds,
 * since the bar's notice sits under this pushed screen.
 */
export function useMinutesEmptyState(): {
  emptyState: ReactNode;
  sheets: ReactNode;
} {
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(
    null,
  );
  const confirm = useCallback((text: string) => {
    setNotice((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
    AccessibilityInfo.announceForAccessibility(text);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice((current) => (current?.id === notice.id ? null : current));
    }, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const { newMinutes, canStart, sheets } = useMeetingQuickActions({ confirm });

  const emptyState = (
    <View>
      <PlaceEmptyState
        hue={EMPTY_STATE_HUE.minutes}
        glyph={(color) => <MinutesGlyph color={color} size={LEAD_TILE_GLYPH} />}
        title={MINUTES_EMPTY_COPY.title}
        body={MINUTES_EMPTY_COPY.body}
        action={
          canStart
            ? {
                label: NEW_ACTION_LABELS.newMinutes,
                hint: QUICK_ACTION_HINTS.newMinutes,
                onPress: () => {
                  setNotice(null);
                  newMinutes();
                },
              }
            : undefined
        }
      />
      {notice ? <InlineNote>{notice.text}</InlineNote> : null}
    </View>
  );
  return { emptyState, sheets };
}
