import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  DIRECTORY_MIN_QUERY_LENGTH,
  useChapterDirectorySearch,
  useDebouncedValue,
  useStartStepFailed,
  useStartStepReached,
  type ChapterDirectoryResult,
  type RecordStartStep,
} from "@repo/hooks";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  directoryRowName,
  foundingChoiceIsComplete,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { ARCHETYPES, type ArchetypeKey } from "@repo/org-archetypes";
import { FOUND_WORDS } from "@repo/validation";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useBackToClose } from "@/lib/back-to-close";
import { useConnection } from "@/lib/connection/use-connection";
import { color, opacity, radius, size, space, text, timing } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Field, SearchField, TextField } from "../../ui/field";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { LinkButton } from "../../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading, PanelLine } from "../join/join-frame";
import { OtherLinkForm } from "../join/other-link-form";

const KINDS = Object.values(ARCHETYPES).map((archetype) => ({
  value: archetype.key as ArchetypeKey,
  label: archetype.label,
}));

/**
 * Find your chapter, on the phone (`M-Found`): Frapp speaking (the gold
 * eyebrow) over the empty house, the search, then one row per
 * directory match with whether it's on Frapp. A row already on Frapp opens a
 * small panel that leads to joining, never to founding a second copy (#6562).
 * Not listed turns to the form for describing it by hand, which goes on the
 * same house. Web's `find-step.tsx`. The panel and the form are this one
 * route's state, so Android's back and the iOS swipe come back to the search
 * from either, as their drawn Back does, rather than leaving the flow.
 *
 * Two steps of the start funnel (#8874): the search with its on-Frapp panel
 * is `find-chapter`, which that panel is a failure of, and the form is
 * `describe-chapter`.
 */
export function FindStep({
  previous,
  record,
  onChoose,
}: {
  /** The choice before this one, so a row picked over another undoes it. */
  previous: FoundingChoice | null;
  record: RecordStartStep;
  onChoose: (choice: FoundingChoice) => void;
}) {
  const [query, setQuery] = useState("");
  const [onFrapp, setOnFrapp] = useState<ChapterDirectoryResult | null>(null);
  const [byHand, setByHand] = useState(false);
  const aside = byHand || onFrapp !== null;
  useBackToClose(aside, () => {
    setByHand(false);
    setOnFrapp(null);
  });
  useHoldSwipeBack(aside);
  useStartStepReached(record, {
    step: byHand ? "describe-chapter" : "find-chapter",
  });

  if (byHand) {
    return (
      <ByHand
        initialOrg={query.trim()}
        onBack={() => setByHand(false)}
        onChoose={(choice) => {
          record({ step: "describe-chapter", outcome: "finished" });
          onChoose(choice);
        }}
      />
    );
  }
  if (onFrapp) {
    return (
      <OnFrappPanel
        row={onFrapp}
        onBack={() => setOnFrapp(null)}
        onLinkOpened={() =>
          record({
            step: "choose-way-in",
            outcome: "finished",
            way: "paste-link",
          })
        }
      />
    );
  }
  return (
    <JoinFrame
      label={FOUND_WORDS.findTitle}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.findTitle}
        />
      }
      house={(width, height) => (
        <House state="empty" width={width} height={height} />
      )}
      body={
        <>
          <SearchField
            value={query}
            onChange={setQuery}
            label={FOUND_WORDS.findLabel}
            placeholder={FOUND_WORDS.findPlaceholder}
          />
          <Results
            query={query}
            record={record}
            onPick={(row) => {
              if (row.on_frapp) {
                record({
                  step: "find-chapter",
                  outcome: "failed",
                  reason: "already_on_frapp",
                });
                setOnFrapp(row);
                return;
              }
              record({
                step: "find-chapter",
                outcome: "finished",
                how: "directory",
              });
              onChoose(choiceFromDirectoryRow(row, previous));
            }}
          />
          <View style={styles.notListed}>
            <LinkButton
              label={FOUND_WORDS.notListed}
              onPress={() => {
                record({
                  step: "find-chapter",
                  outcome: "finished",
                  how: "by-hand",
                });
                setByHand(true);
              }}
            />
          </View>
        </>
      }
      panel={null}
    />
  );
}

/**
 * The directory's rows for what's typed, once it's long enough to ask. The
 * skeleton shows only before the first answer: after that, typing more keeps
 * the last answer on screen, dimmed in place while the next one is on its
 * way, so the list and Not listed under it never jump (#3436).
 */
function Results({
  query,
  record,
  onPick,
}: {
  query: string;
  record: RecordStartStep;
  onPick: (row: ChapterDirectoryResult) => void;
}) {
  const settled = useDebouncedValue(query, timing.searchDebounce);
  const search = useChapterDirectorySearch(settled);
  const asked = settled.trim().length >= DIRECTORY_MIN_QUERY_LENGTH;
  const { isOffline } = useConnection();
  useStartStepFailed(
    record,
    "find-chapter",
    asked && search.isError ? search.error : null,
    isOffline,
  );
  if (!asked) return null;
  if (search.isError) {
    return <PanelLine tone="bad">{FOUND_WORDS.searchFailed}</PanelLine>;
  }
  if (search.isPending) {
    return (
      <Skeleton label={FOUND_WORDS.searching}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }
  const rows = Array.isArray(search.data)
    ? (search.data as ChapterDirectoryResult[])
    : [];
  // An earlier query's answer, kept while this one's is out.
  const stale = search.isPlaceholderData && search.isFetching;
  return (
    <View
      testID="found-results"
      accessibilityState={{ busy: stale }}
      style={stale && styles.stale}
    >
      {rows.length === 0 ? (
        // An earlier query's empty answer says nothing about this one: the
        // line holds its place unseen until this query is answered.
        <View
          testID="found-nothing"
          style={search.isPlaceholderData && styles.unanswered}
          accessibilityElementsHidden={search.isPlaceholderData}
          importantForAccessibility={
            search.isPlaceholderData ? "no-hide-descendants" : "auto"
          }
        >
          <EmptyLine line={FOUND_WORDS.nothingFound(settled.trim())} />
        </View>
      ) : (
        <Group>
          {rows.map((row) => (
            <Row
              key={row.id}
              lead={<Face name={directoryRowName(row)} shape="thing" />}
              title={directoryRowName(row)}
              meta={FOUND_WORDS.rowLine(row.university, row.on_frapp === true)}
              onOpen={() => onPick(row)}
            />
          ))}
        </Group>
      )}
    </View>
  );
}

/**
 * A row that's already on Frapp: a chapter has one house, so the way in is
 * a brother's link (pasted here, into joining's own form) or Back to search.
 */
function OnFrappPanel({
  row,
  onBack,
  onLinkOpened,
}: {
  row: ChapterDirectoryResult;
  onBack: () => void;
  onLinkOpened: () => void;
}) {
  const [pasting, setPasting] = useState(false);
  const name = directoryRowName(row);
  return (
    <JoinFrame
      label={FOUND_WORDS.onFrappTitle(name)}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.findTitle}
        />
      }
      house={(width, height) => (
        <House state="empty" width={width} height={height} />
      )}
      body={
        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <Face name={name} shape="thing" />
            <Text style={styles.panelTitle} accessibilityRole="header">
              {FOUND_WORDS.onFrappTitle(name)}
            </Text>
          </View>
          <Text style={styles.panelLine}>{FOUND_WORDS.onFrappLine}</Text>
        </View>
      }
      panel={
        <>
          {pasting ? (
            <OtherLinkForm autoFocus onOpened={onLinkOpened} />
          ) : (
            <Button
              wide
              variant="main"
              label={FOUND_WORDS.pasteLink}
              onPress={() => setPasting(true)}
            />
          )}
          <Button wide label={FOUND_WORDS.backToSearch} onPress={onBack} />
        </>
      }
    />
  );
}

/**
 * Not listed: the organization, the chapter (optional), the school and what
 * kind of organization it is, typed by hand (`choiceByHand`). A name that
 * names a known organization takes its letters rule and first colour.
 */
function ByHand({
  initialOrg,
  onBack,
  onChoose,
}: {
  initialOrg: string;
  onBack: () => void;
  onChoose: (choice: FoundingChoice) => void;
}) {
  const [org, setOrg] = useState(initialOrg);
  const [chapter, setChapter] = useState("");
  const [school, setSchool] = useState("");
  const [kind, setKind] = useState<ArchetypeKey | null>(null);
  const choice = choiceByHand({
    org,
    chapter,
    school,
    archetype: kind ?? "",
  });
  const complete = kind !== null && foundingChoiceIsComplete(choice);
  return (
    <JoinFrame
      label={FOUND_WORDS.byHandTitle}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.byHandTitle}
          line={FOUND_WORDS.byHandLine}
        />
      }
      house={(width, height) => (
        <House state="empty" width={width} height={height} />
      )}
      body={
        <>
          <Field label={FOUND_WORDS.orgLabel}>
            <TextField
              value={org}
              onChangeText={setOrg}
              placeholder={FOUND_WORDS.orgPlaceholder}
              autoCapitalize="words"
              autoFocus={initialOrg.length === 0}
            />
          </Field>
          <Field label={FOUND_WORDS.chapterLabel}>
            <TextField
              value={chapter}
              onChangeText={setChapter}
              placeholder={FOUND_WORDS.chapterPlaceholder}
              autoCapitalize="words"
            />
          </Field>
          <Field label={FOUND_WORDS.schoolLabel}>
            <TextField
              value={school}
              onChangeText={setSchool}
              placeholder={FOUND_WORDS.schoolPlaceholder}
              autoCapitalize="words"
            />
          </Field>
          <Field label={FOUND_WORDS.kindLabel}>
            <Picker
              value={kind ?? ("" as ArchetypeKey)}
              onChange={setKind}
              options={KINDS}
              label={FOUND_WORDS.kindLabel}
              placeholder={FOUND_WORDS.kindLabel}
            />
          </Field>
        </>
      }
      panel={
        <>
          <Button
            wide
            variant="main"
            label={FOUND_WORDS.next}
            unmet={complete ? null : FOUND_WORDS.byHandMissingWord}
            onPress={() => onChoose(choice)}
          />
          <Button wide label={FOUND_WORDS.back} onPress={onBack} />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  notListed: { alignItems: "flex-start" },
  stale: { opacity: opacity.inFlight },
  unanswered: { opacity: 0 },
  panel: {
    gap: space[2],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  panelHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  panelTitle: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  panelLine: { ...text("meta"), color: color.textMuted },
});
