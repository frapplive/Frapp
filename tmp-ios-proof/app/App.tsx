import { requireOptionalNativeModule } from "expo";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import {
  KeyboardProvider,
  KeyboardStickyView,
} from "react-native-keyboard-controller";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";

const native = requireOptionalNativeModule<{
  read: () => Promise<string | null>;
  accept: () => Promise<string | null>;
  reload: () => Promise<string | null>;
}>("FrappKeyboard");

const MODES = [
  "plain",
  "guard",
  "select",
  "nudge",
  "blur",
  "handoff",
  "native",
  "reload",
] as const;
type Mode = (typeof MODES)[number];
/** How long an accepting mode waits before it reads the words and sends. */
const WAIT_MS = 400;

function Box({ mode }: { mode: Mode }) {
  const field = useRef<TextInput>(null);
  const other = useRef<TextInput>(null);
  const back = useRef(false);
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
    if (mode === "guard") markSent();
    write("");
  };
  const press = () => {
    from.current = performance.now();
    lines.current = [];
    log(`press draft="${now.current}"`);
    const end = now.current.length;
    switch (mode) {
      case "plain":
      case "guard":
        finish();
        break;
      case "select":
        field.current?.setSelection(end, end);
        setTimeout(finish, WAIT_MS);
        break;
      case "nudge":
        field.current?.setSelection(0, 0);
        field.current?.setSelection(end, end);
        setTimeout(finish, WAIT_MS);
        break;
      case "blur":
        field.current?.blur();
        field.current?.focus();
        setTimeout(finish, WAIT_MS);
        break;
      case "handoff":
        back.current = true;
        other.current?.focus();
        setTimeout(finish, WAIT_MS);
        break;
      case "native":
        void native?.accept().then((words) => log(`accept -> "${words}"`));
        setTimeout(finish, WAIT_MS);
        break;
      case "reload":
        void native?.reload().then((words) => log(`reload -> "${words}"`));
        setTimeout(finish, WAIT_MS);
        break;
    }
    setTimeout(() => void native?.read().then((w) => log(`native text "${w}"`)), 1500);
    setTimeout(
      () =>
        setReport(
          `sent="${sent.current}" draft="${now.current}"\n${lines.current.join("\n")}`,
        ),
      5000,
    );
  };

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
              if (mode === "guard" && isStaleEcho(next)) {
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
          <TextInput
            ref={other}
            multiline
            accessible={false}
            onFocus={() => {
              log("other focus");
              if (back.current) {
                back.current = false;
                field.current?.focus();
              }
            }}
            onBlur={() => log("other blur")}
            style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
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
