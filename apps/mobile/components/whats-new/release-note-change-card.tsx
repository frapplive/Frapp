import { StyleSheet, Text, View } from "react-native";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import {
  RELEASE_NOTE_PLACES,
  releaseNoteArea,
  type ReleaseNotePlace,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { LEAD_TILE_GLYPH, LeadTile } from "@/components/lead-tile";
import { NavGlyph } from "@/components/nav-glyph";
import { useRaisedSurfaces } from "@/lib/surfaces";
import { fontFamilyFor, typeRole, useFrappTheme } from "@/lib/theme";

/**
 * One What's new change as its own card (#5571): the glyph of the part of the
 * app it touches in a lead tile, the area's name, and the line. The area is
 * the first one the line names (`releaseNoteArea` in `@repo/validation`), and
 * the glyph is that place's silhouette from the shared nav set, so a Tasks
 * change wears the tab bar's Tasks shape. Web draws the same card
 * (`apps/web/components/whats-new/release-note-change-card.tsx`).
 *
 * `fresh` sets the line in semibold, with "New:" for screen readers, the mark
 * an entry gives the lines its latest update brought. `showPlace` adds "Web"
 * or "Mobile" after the area, for the sheet, which lists changes without the
 * entry's subheadings.
 */
export function ReleaseNoteChangeCard({
  line,
  place,
  fresh = false,
  showPlace = false,
}: {
  line: string;
  place: ReleaseNotePlace;
  fresh?: boolean;
  showPlace?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const surfaces = useRaisedSurfaces();
  const styles = createStyles(tokens);
  const { area, label } = releaseNoteArea(line);
  const placeLabel = showPlace
    ? RELEASE_NOTE_PLACES.find((p) => p.place === place)?.label
    : null;
  return (
    <View style={[styles.card, { backgroundColor: surfaces.card }]}>
      <LeadTile on="card">
        <NavGlyph
          paths={NAV_GLYPHS[area]}
          color={tokens.color.text.mutedForeground}
          size={LEAD_TILE_GLYPH}
        />
      </LeadTile>
      <View style={styles.text}>
        <Text style={styles.area}>
          {placeLabel ? `${label} · ${placeLabel}` : label}
        </Text>
        <Text
          style={[styles.line, fresh && styles.freshLine]}
          accessibilityLabel={fresh ? `New: ${line}` : undefined}
        >
          {line}
        </Text>
      </View>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: tokens.spacing.md,
      padding: tokens.spacing.md,
      borderRadius: tokens.radius.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.hairline,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    area: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    line: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    // A line that came with the latest update: the body size at the
    // semibold face (a face, never `fontWeight`; `typeRole` says why).
    freshLine: {
      fontFamily: fontFamilyFor(600),
    },
  });
}
