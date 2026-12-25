import { requireOptionalNativeModule } from "expo";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import {
  KeyboardProvider,
  KeyboardStickyView,
} from "react-native-keyboard-controller";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";
import { useSettledPress } from "@/lib/use-settled-press";

const native = requireOptionalNativeModule<{
  read: () => Promise<string | null>;
  trace: () => Promise<string[]>;
}>("FrappKeyboard");

/**
 * `auto-*` sends by itself four seconds after the last letter, with no tap on
 * the app, so what a command does to the pending correction shows apart from
 * what the tap does.
 */
const MODES = [
  "plain",
  "wait0",
  "wait50",
  "hook",
  "auto-wait",
  "auto-select",
  "auto-nudge",
  "auto-plain",
] as const;
type Mode = (typeof MODES)[number];
function Box({ mode }: { mode: Mode }) {
  const field = useRef<TextInput>(null);
  const [draft, setDraft] = useState("");
  const now = useRef("");
  const sent = useRef<string | null>(null);
  const lines = useRef<string[]>([]);
  const from = useRef<number | null>(null);
  const [report, setReport] = useState("");
  const log = (line: string) => {
    if (from.current === null) return;
    lines.current.push(
      `${Math.round(performance.now() - from.current)}ms ${line}`,
    );
  };
  (globalThis as { proofLog?: (line: string) => void }).proofLog = log;
  const { markSent, isStaleEcho } = useClearedOnSend(field, draft, "chat");

  useEffect(() => {
    const subs = (
      [
        "keyboardWillShow",
        "keyboardDidShow",
        "keyboardWillHide",
        "keyboardDidHide",
        "keyboardWillChangeFrame",
      ] as const
    ).map((name) =>
      Keyboard.addListener(name, (event) =>
        log(`${name} h=${Math.round(event.endCoordinates.height)}`),
      ),
    );
    return () => subs.forEach((sub) => sub.remove());
  }, []);

  const write = (next: string) => {
    now.current = next;
    setDraft(next);
  };
  const finish = () => {
    sent.current = now.current;
    log(`SEND "${now.current}"`);
    if (mode === "hook") markSent();
    write("");
  };
  // The app's own: the words as this render has them, so a press that ran on
  // an older render would send older words.
  const settled = useSettledPress(() => {
    sent.current = draft;
    log(`SEND "${draft}"`);
    markSent();
    write("");
  });
  const press = () => {
    from.current = performance.now();
    lines.current = [];
    log(`press draft="${now.current}"`);
    const end = now.current.length;
    switch (mode) {
      case "plain":
      case "auto-plain":
        finish();
        break;
      case "wait0":
        setTimeout(finish, 0);
        break;
      case "wait50":
        setTimeout(finish, 50);
        break;
      case "hook":
        settled();
        break;
      case "auto-wait":
        setTimeout(finish, 1000);
        break;
      case "auto-select":
        field.current?.setSelection(end, end);
        setTimeout(finish, 1000);
        break;
      case "auto-nudge":
        field.current?.setSelection(0, 0);
        field.current?.setSelection(end, end);
        setTimeout(finish, 1000);
        break;
    }
    setTimeout(async () => {
      const words = await native?.read();
      const trace = (await native?.trace()) ?? [];
      setReport(
        `sent="${sent.current}" draft="${now.current}" native="${words}"\n${lines.current.join("\n")}\nnative: ${trace.join(" | ")}`,
      );
    }, 4000);
  };
  const auto = useRef(press);
  useEffect(() => {
    auto.current = press;
  });
  useEffect(() => {
    if (!mode.startsWith("auto-") || !draft || sent.current !== null) return;
    const id = setTimeout(() => auto.current(), 4000);
    return () => clearTimeout(id);
  }, [mode, draft]);

  return (
    <>
      <Text testID="report" style={{ color: "#fff", fontSize: 10, margin: 12 }}>
        {report || "none"}
      </Text>
      <View style={{ flex: 1 }} />
      <KeyboardStickyView>
        <View style={{ backgroundColor: "#333", padding: 12, gap: 8 }}>
          <TextInput
            ref={field}
            testID="field"
            multiline
            value={draft}
            onChangeText={(next) => {
              log(`change "${next}"`);
              if (mode === "hook" && isStaleEcho(next)) {
                log("turned away");
                return;
              }
              write(next);
            }}
            onFocus={() => log("focus")}
            onBlur={() => log("blur")}
            onSelectionChange={(event) => {
              const { start, end } = event.nativeEvent.selection;
              log(`selection ${start},${end}`);
            }}
            style={{ color: "#fff", fontSize: 18, minHeight: 40 }}
          />
          <Pressable
            testID="send"
            accessibilityRole="button"
            onPress={press}
            style={{
              alignSelf: "flex-end",
              width: 60,
              height: 40,
              backgroundColor: draft ? "#fff" : "#666",
            }}
          >
            <Text>Send</Text>
          </Pressable>
        </View>
      </KeyboardStickyView>
    </>
  );
}

export default function App() {
  const [mode, setMode] = useState<Mode>("plain");
  return (
    <KeyboardProvider>
      <View style={{ flex: 1, backgroundColor: "#111", paddingTop: 60 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {MODES.map((name) => (
            <Pressable
              key={name}
              testID={`mode-${name}`}
              accessibilityRole="button"
              onPress={() => setMode(name)}
              style={{
                padding: 8,
                backgroundColor: name === mode ? "#fff" : "#888",
              }}
            >
              <Text>{name}</Text>
            </Pressable>
          ))}
        </View>
        <Box key={mode} mode={mode} />
      </View>
    </KeyboardProvider>
  );
}
