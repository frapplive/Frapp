import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  type ChapterProfileSettings,
} from "@repo/hooks";
import { color, space, text } from "../theme";
import { ViewOnly } from "../ui/locked";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * Chapter profile's own parts on the phone, shared by its screens: the
 * config read's states, a pick of one and the View only mark. Its fields
 * save on their own through `SavedField` (`./saved-field`). Web's are
 * `apps/web/frapp/settings/chapter-profile-field.tsx`.
 */

/**
 * The part of a screen that reads the chapter's config: its rows in their
 * loaded shape while the read is out, the failure with Try again in their
 * place.
 */
export function ConfigGate({
  settings,
  rows = 3,
  children,
}: {
  settings: ChapterProfileSettings;
  rows?: number;
  children: ReactNode;
}) {
  const config = settings.configQuery;
  if (config.data) return <>{children}</>;
  if (config.isError) {
    return (
      <ErrorCard
        title={WORDS.configLoadFailed}
        error={config.error}
        onRetry={() => void config.refetch()}
        retrying={config.isFetching}
      />
    );
  }
  return (
    <Skeleton label={WORDS.configLoadFailed}>
      <Group>
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} lead="none" size="compact" />
        ))}
      </Group>
    </Skeleton>
  );
}

/**
 * Over a screen, or a part of one, the viewer's role can only read: "View
 * only" with a lock at the trailing edge, whose word says what, never which
 * key (`why`, Chapter profile's own by default). Its fields are facts, not
 * greyed controls (`SavedField`'s `locked`). A section with a header puts
 * `ViewOnly` in the header's `action` instead.
 */
export function ReadOnlyLine({ why = WORDS.readOnly }: { why?: string }) {
  return (
    <View style={styles.viewOnly}>
      <ViewOnly why={why} />
    </View>
  );
}

/** A line under a group, muted. */
export function Footnote({ children }: { children: string }) {
  return <Text style={styles.footnote}>{children}</Text>;
}

/**
 * Pick one of a few, saved the moment it is picked: a radio group for who
 * may change it, the same rows with the current one checked for who may
 * only read it.
 */
export function Choices<T extends string>({
  label,
  value,
  options,
  editable,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; title: string; meta?: string }[];
  editable: boolean;
  onChange: (value: T) => void;
}) {
  if (!editable) {
    return (
      <Group>
        {options.map((option) => (
          <Row
            key={option.value}
            title={option.title}
            meta={option.meta}
            current={option.value === value}
            trailing={
              option.value === value ? (
                <Symbol name="check" tint={color.text} />
              ) : null
            }
          />
        ))}
      </Group>
    );
  }
  return (
    <RadioGroup
      label={label}
      value={value}
      onChange={(next: T) => {
        if (next !== value) onChange(next);
      }}
    >
      {options.map((option) => (
        <RadioRow
          key={option.value}
          value={option.value}
          title={option.title}
          meta={option.meta}
        />
      ))}
    </RadioGroup>
  );
}

const styles = StyleSheet.create({
  viewOnly: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: space[1],
  },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
  },
});
