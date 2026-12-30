import { BETWEEN_WORDS, NEW_MESSAGE_WORDS } from "@repo/validation";
import { color, size } from "@repo/theme/phone";
import { Byline } from "@repo/ui/phone/byline";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { Chip } from "@repo/ui/phone/chip";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { MessageFrame, MessageLead } from "@repo/ui/phone/message-frame";
import { MessageWords } from "@repo/ui/phone/message-words";
import { Plate } from "@repo/ui/phone/plate";
import { SenderFace } from "@repo/ui/phone/sender-face";
import { ToField } from "@repo/ui/phone/to-field";
import { TopName } from "@repo/ui/phone/top-name";
import { bylineStates } from "@repo/ui/states/byline";
import { toFieldStates } from "@repo/ui/states/to-field";
import { StyleSheet, View } from "react-native";
import { ComposerRefusal } from "../chat/composer-box";
import { OutsidePeople } from "../chat/other-chapters";
import { Note, type Say, Section, Stack, tintOf } from "./gallery-kit";

const { chapter: MARKED } = bylineStates["someone from another chapter"]!.tag!;
const DELTA = {
  id: "delta",
  kind: "chapter" as const,
  name: MARKED.name,
  mark_text: MARKED.mark_text ?? null,
  color: MARKED.color ?? color.held,
};
const lineOf = (people: number, chapters: number) =>
  BETWEEN_WORDS.groupLine(
    people,
    Array.from({ length: chapters }, () => ({ kind: "chapter" })),
  );

const EXEC = [
  ["Kai Reyes", "President"],
  ["Andre Hargrove", "Vice president"],
  ["Isaac Lindqvist", "Treasurer"],
  ["Isaac Fielding", "Secretary"],
].map(([name, title]) => ({
  key: name!,
  line: title!,
  person: {
    user_id: name!,
    name: name!,
    avatar_url: null,
    title: title!,
    chapter: DELTA,
    reach: "open" as const,
    can_group: true,
  },
}));

const SAID = [
  { name: "Kai Reyes", role: "President", words: "perfect. 8 to 11?" },
  { name: "Theo Vasquez", role: null, words: "our house or a venue" },
  { name: "Reid Quintero", role: "Social chair", words: "we can do the 16th" },
];

/** A group with people of two chapters, and what starts one. */
export function Groups({ say }: { say: Say }) {
  return (
    <>
      <Section title="Who a message is to">
        <Stack>
          {Object.entries(toFieldStates).map(
            ([state, { picked, ...field }]) => (
              <View key={state}>
                <To people={picked} {...field} />
                <Note>{state}</Note>
              </View>
            ),
          )}
        </Stack>
      </Section>

      <Section title="A group between chapters">
        <View>
          <Top name="Mixer plan" line={lineOf(4, 2)} say={say} />
          {SAID.map(({ name, role, words }, index) => (
            <MessageFrame key={name} density="cozy" startsRun>
              <MessageLead density="cozy">
                <SenderFace name={name} tint={tintOf(index)} />
              </MessageLead>
              <View style={styles.words}>
                <Byline
                  name={name}
                  tag={role ? { chapter: DELTA, role } : null}
                  time="7:06 PM"
                />
                <MessageWords>{words}</MessageWords>
              </View>
            </MessageFrame>
          ))}
        </View>
        <Note>Open, with a tag on whoever is at another chapter</Note>
        <View>
          <Top name="Kai Reyes, Reid Quintero" line={lineOf(3, 2)} say={say} />
          <EmptyPlace place="channel" />
        </View>
        <Note>Before its first message</Note>
        <View>
          <Top name="Group message" line={lineOf(1, 1)} say={say} />
          <ComposerRefusal line={BETWEEN_WORDS.closed} />
        </View>
        <Note>Once everyone else has left</Note>
        <AtInset>
          <To people={EXEC.map(({ person }) => person.name)} value="" />
        </AtInset>
        <Note>A new message to several</Note>
        <AtInset>
          <Plate
            color={DELTA.color}
            over="Westfield University"
            name={DELTA.name}
            lead={
              <ChapterMark {...markOf(DELTA)} size="bare" on={DELTA.color} />
            }
          />
        </AtInset>
        <View>
          <OutsidePeople
            title={BETWEEN_WORDS.execBoard}
            people={EXEC}
            atTheirs
            onPick={() => say("Writes to them")}
            onAll={() => say("Writes to all of them")}
          />
        </View>
        <Note>A chapter whose exec board one message can go to</Note>
      </Section>
    </>
  );
}

function Top({ name, line, say }: { name: string; line: string; say: Say }) {
  return (
    <View style={styles.top}>
      <TopName
        name={name}
        lead={<Face name={name} size="small" />}
        line={{
          words: line,
          track: "gallery: its people",
          onPress: () => say("Opens its people"),
        }}
        entries={[]}
      />
    </View>
  );
}

function To({
  people,
  ...field
}: {
  people: readonly string[];
  value: string;
  placeholder?: string;
  closed?: boolean;
}) {
  return (
    <ToField
      {...field}
      label={NEW_MESSAGE_WORDS.to}
      inputLabel={NEW_MESSAGE_WORDS.to}
      chips={people.map((name, index) => (
        <Chip
          key={name}
          label={name}
          lead={<Face name={name} tint={tintOf(index)} size="small" />}
          onRemove={() => undefined}
          removeLabel={NEW_MESSAGE_WORDS.remove(name)}
        />
      ))}
      onChangeText={() => undefined}
      onBackspaceEmpty={() => undefined}
    />
  );
}

const styles = StyleSheet.create({
  top: { minHeight: size.touch },
  words: { flex: 1, minWidth: 0 },
});
