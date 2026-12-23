import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Dimensions, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardProvider, useKeyboardHandler } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue } from "react-native-reanimated";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { scheduleOnRN } from "react-native-worklets";
import html from "./house-html";

/*
 * A throwaway proof, not Frapp's code: the drawing runs in a WebView under
 * native fields, and the app tells it what to show. It plays itself through and
 * sends what it measured to the machine it runs on.
 */
const T0 = Date.now();
const HOST = "http://127.0.0.1:8099";
const send = (m) => {
  const line = JSON.stringify({ at: Date.now() - T0, ...m });
  console.log("PROOF " + line);
  fetch(HOST + "/log", { method: "POST", body: line }).catch(() => {});
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://house.invalid/";

export default function App() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <Proof />
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

function Proof() {
  const insets = useSafeAreaInsets();
  const web = useRef(null);
  const words = useRef(null);
  const pad = useRef(null);
  const safe = useSharedValue(insets.bottom);
  useEffect(() => { safe.value = insets.bottom; }, [insets.bottom, safe]);
  const [scene, setScene] = useState("house");
  const [value, setValue] = useState("");
  const inside = useRef(null);
  const started = useRef(false);
  const panel = useRef(0);
  const kbTarget = useRef(0);
  const kb = useSharedValue(0);
  const frames = useSharedValue([]);

  const tell = useCallback((...list) => {
    web.current?.injectJavaScript(`window.house&&house(${JSON.stringify(list)});true`);
  }, []);
  const settle = useCallback(() => tell(["top", insets.top], ["bottom", panel.current + Math.max(0, kbTarget.current - insets.bottom)]), [insets.bottom, insets.top, tell]);
  const heading = useCallback((h) => { kbTarget.current = h; tell(["typing", h > 0]); settle(); }, [settle, tell]);
  const ended = useCallback((list, h) => {
    const gaps = list.slice(1).map((f, i) => f[0] - list[i][0]);
    send({ t: "keyboard", to: Math.round(h), steps: list.length, ms: list.length ? Math.round(list.at(-1)[0] - list[0][0]) : 0, worstGap: gaps.length ? Math.round(Math.max(...gaps)) : 0, heights: list.map((f) => Math.round(f[1])) });
  }, []);

  /* the phone's own frames, beside the picture's: a gap in both is the machine */
  const ui = useSharedValue([]);
  useFrameCallback((f) => { "worklet"; const g = f.timeSincePreviousFrame; if (g != null) ui.value.push(Math.round(g)); });
  const phase = useCallback((next) => {
    const g = ui.value; ui.value = [];
    if (g.length > 1) { const b = [...g].sort((x, y) => x - y); send({ t: "native", before: next, frames: g.length, p50: b[b.length >> 1], p95: b[Math.floor(b.length * 0.95)], worst: b.at(-1), gaps: g.map((x, i) => [i, x]).filter((x) => x[1] > 60).slice(0, 12) }); }
    tell(["phase", next]);
  }, [tell, ui]);

  useKeyboardHandler({
    onStart: (e) => { "worklet"; frames.value = []; scheduleOnRN(heading, e.height); },
    onMove: (e) => { "worklet"; kb.value = e.height; frames.value = [...frames.value, [Date.now(), e.height]]; },
    onInteractive: (e) => { "worklet"; kb.value = e.height; },
    onEnd: (e) => { "worklet"; kb.value = e.height; scheduleOnRN(ended, frames.value, e.height); },
  }, []);

  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, kb.value - safe.value) }] }));

  /* where the field really sits against the keyboard, asked of the phone itself */
  const check = async (name) => {
    const field = name === "code" ? pad : words;
    const k = Keyboard.metrics();
    const box = await new Promise((r) => field.current ? field.current.measureInWindow((x, y, w, h) => r({ y, h })) : r(null));
    send({ t: "seat", name, field: box && { top: Math.round(box.y), bottom: Math.round(box.y + box.h) }, keyboardTop: k ? Math.round(k.screenY) : null, focused: !!field.current?.isFocused(), screen: Math.round(Dimensions.get("screen").height) });
  };
  const type = async (word, key) => { for (let i = 1; i <= word.length; i++) { const v = word.slice(0, i); setValue(v); if (key) tell([key, key === "digits" ? i : v]); await wait(110); } };
  const go = (name) => { setValue(""); setScene(name); };

  const play = async () => {
    if (started.current) return;
    started.current = true;
    const mode = await fetch(HOST + "/mode").then((r) => r.text()).catch(() => "drawing");
    send({ t: "mode", mode });
    if (mode === "blank") tell(["blank", 1]);
    await wait(600);
    phase("still"); await wait(3000);
    phase("keyboard up, email"); go("email"); tell(["close", 1]); await wait(60); words.current?.focus(); await wait(1600); await check("email");
    phase("typing an email"); await type("casey@cru.edu"); await wait(300);
    /* the number pad takes over from the letters, the keyboard never leaving */
    phase("to the number pad"); go("code"); await wait(40); pad.current?.focus(); await wait(1100); await check("code");
    phase("typing the code"); await type("482913", "digits"); await wait(400);
    /* the field stays and rides it down */
    phase("keyboard down"); Keyboard.dismiss(); await wait(900); await check("down");
    phase("the walk in"); go("walking"); const arrived = new Promise((r) => { inside.current = r; }); tell(["walk", 1]); await Promise.race([arrived, wait(12000)]); await wait(300);
    phase("keyboard up, name"); go("name"); await wait(60); words.current?.focus(); await wait(1500);
    phase("typing a name"); await type("Kappa Tau Gamma", "name"); await wait(700); await check("name");
    phase("keyboard down, name"); Keyboard.dismiss(); await wait(900);
    phase("the room fills"); go("open"); tell(["fill", 1]); await wait(4200);
    /* the same field, up and down fast, as a thumb does: turned round while it moves */
    phase("up and down fast"); go("name"); await wait(60);
    for (const ms of [260, 260, 260, 260, 120, 120, 180, 180]) { words.current?.focus(); await wait(ms); Keyboard.dismiss(); await wait(ms); }
    words.current?.focus(); await wait(1500); await check("after-fast");
    phase("end"); await wait(400);
    send({ t: "done" });
  };

  useEffect(() => {
    send({ t: "mounted", os: Platform.OS, version: Platform.Version });
    const s = AppState.addEventListener("change", (v) => send({ t: "appstate", v }));
    return () => s.remove();
  }, []);

  const typing = scene === "email" || scene === "code" || scene === "name";
  return (
    <View style={styles.fill}>
      <WebView
        ref={web}
        source={{ html, baseUrl: BASE }}
        style={styles.web}
        originWhitelist={["*"]}
        onShouldStartLoadWithRequest={(r) => r.url === BASE || r.url === "about:blank"}
        incognito
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        hideKeyboardAccessoryView
        onContentProcessDidTerminate={() => send({ t: "terminated" })}
        onRenderProcessGone={() => send({ t: "terminated" })}
        onMessage={(e) => {
          const m = JSON.parse(e.nativeEvent.data);
          send(m);
          if (m.t === "ready") settle();
          if (m.t === "drawn") play();
          if (m.t === "inside") inside.current?.();
        }}
      />
      <Animated.View style={[styles.panel, lift]} pointerEvents="box-none">
        <View style={[styles.inner, { paddingBottom: insets.bottom + 16 }]} onLayout={(e) => { panel.current = e.nativeEvent.layout.height; settle(); }}>
          {scene === "house" ? (
            <>
              <Button main label="Continue with Apple" />
              <Button label="Continue with Google" />
              <Button label="Continue with email" />
            </>
          ) : null}
          {typing ? (
            <>
              <Text style={styles.title}>{scene === "email" ? "What's your email?" : scene === "code" ? "Check your email" : "Chapter name"}</Text>
              <View style={styles.slot}>
                <TextInput ref={words} value={scene === "code" ? "" : value} onChangeText={setValue} style={[styles.field, scene === "code" && styles.away]} autoCorrect={false} autoCapitalize="none" spellCheck={false} keyboardAppearance="dark" keyboardType={scene === "name" ? "default" : "email-address"} />
                <TextInput ref={pad} value={scene === "code" ? value : ""} onChangeText={setValue} style={[styles.field, scene !== "code" && styles.away]} keyboardAppearance="dark" keyboardType="number-pad" />
              </View>
              <Button main label="Continue" />
            </>
          ) : null}
          {scene === "open" ? <Button main label="Invite members" /> : null}
        </View>
      </Animated.View>
    </View>
  );
}

function Button({ label, main }) {
  return (
    <Pressable style={[styles.button, main ? styles.main : styles.quiet]} accessibilityRole="button">
      <Text style={[styles.label, { color: main ? "#0b0a0d" : "#f5f5f5" }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#0b0a0d" },
  web: { ...StyleSheet.absoluteFillObject, backgroundColor: "#0b0a0d" },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0 },
  inner: { paddingHorizontal: 16, gap: 12 },
  title: { color: "#f5f5f5", fontSize: 22, fontWeight: "600", textAlign: "center" },
  slot: { height: 48 },
  away: { opacity: 0 },
  field: { ...StyleSheet.absoluteFillObject, height: 48, borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,.36)", backgroundColor: "rgba(20,19,23,.9)", color: "#f5f5f5", paddingHorizontal: 18, fontSize: 17 },
  button: { height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  main: { backgroundColor: "#f5f5f5" },
  quiet: { borderWidth: 1, borderColor: "rgba(255,255,255,.36)", backgroundColor: "rgba(11,10,13,.28)" },
  label: { fontSize: 16, fontWeight: "700" },
});
