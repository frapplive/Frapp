import { useCallback, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { MINUTES_EMPTY_COPY, NEW_ACTION_LABELS } from "@repo/validation";
import { InlineNote } from "@/components/inline-note";
import { LEAD_TILE_GLYPH } from "@/components/lead-tile";
import { MinutesGlyph } from "@/components/more/more-glyphs";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { useMeetingQuickActions } from "@/components/quick-actions/meeting-actions";
import { EMPTY_STATE_HUE } from "@/lib/more/destination-hue";
import { QUICK_ACTION_HINTS } from "@/lib/quick-actions";

/**
 * Documents opened on the Minutes file type with no minutes posted yet
 * (#6281, the part of #5574 its PR left out): the minutes glyph on a tile in
 * Minutes' hue, what will be filed here, and New minutes for a member who
 * can start them.
 *
 * New minutes is the +'s own (`useMeetingQuickActions`): the same gate
 * (the meetings module on and `meetings:record`, the check `POST
 * /v1/meetings` makes), the same meeting picked for them and the same sheet,
 * so starting minutes from here is no different from starting them from the
 * +. Everyone else reads the title and the line with no button. The hook
 * lives here rather than on Documents so the calendar and recorder reads it
 * makes stay off the screen whenever it has rows.
 *
 * What the + would say above its bar (a calendar that didn't load, a start
 * the server refused) is said here as one line under the block, since the
 * bar's notice sits under this pushed screen.
 */
export function MinutesEmptyState() {
  const [notice, setNotice] = useState<string | null>(null);
  const confirm = useCallback((text: string) => {
    setNotice(text);
    AccessibilityInfo.announceForAccessibility(text);
  }, []);
  const { newMinutes, canStart, sheets } = useMeetingQuickActions({ confirm });
  return (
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
      {notice ? <InlineNote>{notice}</InlineNote> : null}
      {sheets}
    </View>
  );
}
