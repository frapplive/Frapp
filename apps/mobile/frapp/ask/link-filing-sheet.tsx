import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { RESOURCES_WORDS } from "@repo/hooks";
import { ACCESS_WORDS } from "@repo/hooks/resource-access";
import {
  useLinkFilingPicker,
  type LinkFilingPlace,
} from "@repo/hooks/link-filing";
import type { GoogleDriveLinkFiling } from "@repo/hooks/use-google-drive-links";
import { ASK_LINK_WORDS, LINK_FILING_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { color, scrollbar, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { SearchField } from "../ui/field";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";

type Filing = {
  link: string;
  filing: GoogleDriveLinkFiling;
  onAdded: (document: { id: string; title: string }, line: string) => void;
  onFailed: (reason: string) => void;
};

/**
 * Add to Documents' folder picker on the phone (#8555, Paul 2026-12-21:
 * "defo need a "suggested" option pre highlighted and a search. and we need
 * to think about sharing perms when that comes"): web's popover
 * (`link-filing-panel.tsx`) as a sheet, since it has a search and a list.
 * What it holds and says is `useLinkFilingPicker`'s, which web draws too.
 */
export function LinkFilingSheet({
  open,
  onClose,
  ...filing
}: { open: boolean; onClose: () => void } & Filing) {
  return open ? <OpenSheet onClose={onClose} {...filing} /> : null;
}

function OpenSheet({ onClose, ...filing }: { onClose: () => void } & Filing) {
  const picker = useLinkFilingPicker(filing);
  const [choosingWho, setChoosingWho] = useState(false);
  return (
    <Sheet
      open
      track="link-filing: folders"
      height="tall"
      scrolls={false}
      title={
        choosingWho ? ACCESS_WORDS.fileTitle : ASK_LINK_WORDS.addToDocuments
      }
      onStepBack={choosingWho ? () => setChoosingWho(false) : undefined}
      onClose={onClose}
    >
      {picker.state === "failed" ? (
        <ErrorCard title={RESOURCES_WORDS.cantLoad} onRetry={picker.retry} />
      ) : picker.state === "loading" ? (
        <Skeleton label={ASK_LINK_WORDS.addToDocuments}>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : choosingWho ? (
        <WhoCanSee picker={picker} />
      ) : (
        <Folders picker={picker} onWho={() => setChoosingWho(true)} />
      )}
    </Sheet>
  );
}

type Picker = ReturnType<typeof useLinkFilingPicker>;

/** The search, the folders, and at the foot who will see it and Add. */
function Folders({ picker, onWho }: { picker: Picker; onWho: () => void }) {
  const { note } = picker;
  const row = (place: LinkFilingPlace) => {
    const picked = picker.isChosen(place);
    return (
      <Row
        key={place.key}
        track="link-filing: folder"
        size="base"
        lead={
          <Symbol
            name={place.name === null ? "home" : "folder"}
            tint={color.textMuted}
          />
        }
        title={place.label}
        meta={place.meta}
        current={picked}
        trailing={picked ? <Symbol name="check" size="small" /> : undefined}
        onOpen={() => {
          if (!picked) selectionHaptic();
          picker.choose(place);
        }}
      />
    );
  };
  return (
    <View style={styles.fill}>
      <SearchField
        size="base"
        value={picker.query}
        onChange={picker.setQuery}
        placeholder={RESOURCES_WORDS.searchFolders}
      />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        indicatorStyle={scrollbar.indicatorOnPhone}
      >
        {picker.noMatch ? (
          <EmptyLine line={RESOURCES_WORDS.noFolderMatches} />
        ) : null}
        {picker.sections.map((section) => (
          <View key={section.title ?? "found"}>
            {section.title ? <SectionHeader title={section.title} /> : null}
            <Group look="bare">{section.places.map(row)}</Group>
          </View>
        ))}
      </ScrollView>
      <View style={styles.foot}>
        {picker.whoOptions.length > 1 ? (
          <Group look="bare">
            <Row
              track="link-filing: who can see"
              size="compact"
              lead={<Symbol name="viewAs" tint={color.textMuted} />}
              title={ACCESS_WORDS.fileTitle}
              label={`${ACCESS_WORDS.fileTitle}, ${picker.whoValue}`}
              trailing={
                <>
                  <Text style={styles.value} numberOfLines={1}>
                    {picker.whoValue}
                  </Text>
                  <Symbol name="open" size="small" tint={color.textMuted} />
                </>
              }
              onOpen={onWho}
            />
          </Group>
        ) : null}
        {note ? (
          <View style={styles.note}>
            {note.warns ? (
              <Symbol name="problem" size="small" tint={color.warn} />
            ) : null}
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.noteWords, note.warns && styles.noteWarns]}
            >
              {note.text}
            </Text>
          </View>
        ) : null}
        <View style={styles.add}>
          <Button
            variant="main"
            size="base"
            track="link-filing: add"
            label={LINK_FILING_WORDS.add}
            unmet={picker.unmet}
            pending={picker.pending}
            onPress={picker.submit}
          />
        </View>
      </View>
    </View>
  );
}

/** Who can see this one file, over the folders, with the way back to them. */
function WhoCanSee({ picker }: { picker: Picker }) {
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.who}
      indicatorStyle={scrollbar.indicatorOnPhone}
    >
      <RadioGroup
        value={picker.who}
        onChange={picker.setWho}
        label={ACCESS_WORDS.fileTitle}
      >
        {picker.whoOptions.map(({ value, label, line }) => (
          <RadioRow key={value} value={value} title={label} meta={line} />
        ))}
      </RadioGroup>
      {picker.who === "roles" ? (
        <View style={styles.roles}>
          {picker.roleOptions.map((option) => (
            <Checkbox
              key={option.entry}
              track="link-filing: role"
              checked={picker.roles.isPicked(option.entry)}
              disabled={picker.roles.isFixed(option.entry)}
              onCheckedChange={(on) => picker.roles.setPicked(option.entry, on)}
            >
              {option.name}
            </Checkbox>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { gap: space[2], paddingTop: space[3], paddingBottom: space[3] },
  foot: {
    gap: space[2.5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    paddingTop: space[1.5],
  },
  value: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  note: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.controlInset,
  },
  noteWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  noteWarns: { color: color.warn },
  add: { alignItems: "flex-start", paddingHorizontal: size.controlInset },
  who: { gap: space[3], paddingBottom: space[3] },
  roles: { paddingHorizontal: size.controlInset },
});
