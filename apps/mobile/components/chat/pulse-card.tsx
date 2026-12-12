import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import type { PulsePayload } from "@repo/chat-core/integrations";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";
import {
  CardEyebrow,
  ChatCardShell,
  type ChatCardFrameProps,
} from "./chat-card";

const MOBILE_PULSE_ROUTES: Record<string, Href> = {
  "/events": "/events",
  "/directory": "/directory",
  "/activity": "/tasks",
  "/hours": "/service-hours",
  "/dues": "/dues",
  "/points": "/points",
};

/**
 * Weekly chapter pulse card on mobile (`spec/behavior/chat/catch-up.md`).
 *
 * Displays aggregate counts for the week with one-tap module navigation
 * buttons matching the approved Stitch layout.
 */
export function PulseCard({
  payload,
  ...frame
}: ChatCardFrameProps & { payload: PulsePayload }) {
  const router = useRouter();
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);

  const isOfficerPulse = payload.sections.some(
    (s) => s.key === "tasks" || s.key === "hours" || s.key === "dues",
  );
  const eyebrow = isOfficerPulse ? "Officer pulse" : "Weekly pulse";

  return (
    <ChatCardShell
      {...frame}
      header={
        <View style={styles.accentBar} testID="pulse-card">
          <CardEyebrow label={eyebrow} />
          <Text style={styles.title}>{payload.heading}</Text>
          <View style={styles.sectionList}>
            {payload.sections.map((section) => (
              <View key={section.key} style={styles.sectionRow}>
                <Text style={styles.sectionLabel} numberOfLines={2}>
                  {section.label}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={section.cta}
                  onPress={() =>
                    router.push(
                      MOBILE_PULSE_ROUTES[section.href] ??
                        (section.href as Href),
                    )
                  }
                  style={({ pressed }) => [
                    styles.ctaPill,
                    pressed && styles.ctaPillPressed,
                  ]}
                >
                  <Text style={styles.ctaText}>{section.cta}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      }
    />
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    accentBar: {
      borderLeftWidth: 2,
      borderLeftColor: tokens.color.gold.askText,
      paddingLeft: tokens.spacing.sm,
      gap: tokens.spacing.xs,
    },
    title: {
      ...typeRole({
        ...tokens.typography.role.body,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.foreground,
    },
    sectionList: {
      marginTop: tokens.spacing.xs,
      gap: tokens.spacing.sm,
    },
    sectionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: tokens.spacing.sm,
      flexWrap: "wrap",
    },
    sectionLabel: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
      flexShrink: 1,
    },
    ctaPill: {
      paddingHorizontal: tokens.spacing.sm + 2,
      paddingVertical: tokens.spacing.xs,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.control,
      backgroundColor: tokens.color.surface.card,
    },
    ctaPillPressed: {
      opacity: 0.72,
    },
    ctaText: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.gold.askText,
    },
  });
}
