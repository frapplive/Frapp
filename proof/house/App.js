import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Dimensions, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardProvider, useKeyboardHandler } from "react-native-keyboard-controller";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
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
  const field = useRef(null);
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
  const settle = useCallback(() => tell(["bottom", panel.current + kbTarget.current]), [tell]);
  const heading = useCallback((h) => { kbTarget.current = h; tell(["typing", h > 0]); settle(); }, [settle, tell]);
  const ended = useCallback((list, h) => {
    const gaps = list.slice(1).map((f, i) => f[0] - list[i][0]);
    send({ t: "keyboard", to: Math.round(h), steps: list.length, ms: list.length ? Math.round(list.at(-1)[0] - list[0][0]) : 0, worstGap: gaps.length ? Math.round(Math.max(...gaps)) : 0, heights: list.map((f) => Math.round(f[1])) });
  }, []);

  useKeyboardHandler({
    onStart: (e) => { "worklet"; frames.value = []; scheduleOnRN(heading, e.height); },
    onMove: (e) => { "worklet"; kb.value = e.height; frames.value = [...frames.value, [Date.now(), e.height]]; },
    onInteractive: (e) => { "worklet"; kb.value = e.height; },
    onEnd: (e) => { "worklet"; kb.value = e.height; scheduleOnRN(ended, frames.value, e.height); },
  }, []);

  const lift = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.max(0, kb.value - (kb.value > 0 ? 0 : 0)) }] }));

  /* where the field really sits against the keyboard, asked of the phone itself */
  const check = async (name) => {
    const k = Keyboard.metrics();
    const box = await new Promise((r) => field.current ? field.current.measureInWindow((x, y, w, h) => r({ y, h })) : r(null));
    send({ t: "seat", name, field: box && { top: Math.round(box.y), bottom: Math.round(box.y + box.h) }, keyboardTop: k ? Math.round(k.screenY) : null, focused: !!field.current?.isFocused(), screen: Math.round(Dimensions.get("screen").height) });
    await fetch(HOST + "/shot?" + name).catch(() => {});
  };
  const type = async (word, key) => { for (let i = 1; i <= word.length; i++) { const v = word.slice(0, i); setValue(v); if (key) tell([key, key === "digits" ? i : v]); await wait(110); } };
  const go = (name) => { setValue(""); setScene(name); };

  const play = async () => {
    if (started.current) return;
    started.current = true;
    settle();
    await wait(600);
    tell(["phase", "house, still"]); await wait(5000); await check("house");
    tell(["phase", "keyboard up, email"]); go("email"); tell(["close", 1]); await wait(60); field.current?.focus(); await wait(1600); await check("email");
    tell(["phase", "typing an email"]); await type("casey@cru.edu"); await wait(300);
    tell(["phase", "code"]); go("code"); await wait(60); field.current?.focus(); await wait(900); await type("482913", "digits"); await wait(500); await check("code");
    tell(["phase", "the walk in"]); Keyboard.dismiss(); go("walking"); const arrived = new Promise((r) => { inside.current = r; }); tell(["walk", 1]); await Promise.race([arrived, wait(9000)]); await wait(300); await fetch(HOST + "/shot?inside").catch(() => {});
    tell(["phase", "keyboard up, name"]); go("name"); await wait(60); field.current?.focus(); await wait(1500);
    tell(["phase", "typing a name"]); await type("Kappa Tau Gamma", "name"); await wait(700); await check("name");
    tell(["phase", "the room fills"]); Keyboard.dismiss(); go("open"); tell(["fill", 1]); await wait(4200); await fetch(HOST + "/shot?open").catch(() => {});
    /* the same field, up and down fast, as a thumb does */
    tell(["phase", "keyboard up and down fast"]); go("name"); await wait(60);
    for (let i = 0; i < 4; i++) { field.current?.focus(); await wait(260); Keyboard.dismiss(); await wait(260); }
    field.current?.focus(); await wait(1500); await check("after-fast");
    tell(["phase", "end"]); await wait(300);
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
          if (m.t === "drawn") play();
          if (m.t === "inside") inside.current?.();
        }}
      />
      <Animated.View style={[styles.panel, lift]} pointerEvents="box-none">
        <View style={[styles.inner, { paddingBottom: typing ? 16 : insets.bottom + 16 }]} onLayout={(e) => { panel.current = e.nativeEvent.layout.height; settle(); }}>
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
              <TextInput ref={field} testID="field" value={value} onChangeText={setValue} style={styles.field} placeholderTextColor="rgba(255,255,255,.5)" autoCorrect={false} autoCapitalize="none" spellCheck={false} keyboardAppearance="dark" keyboardType={scene === "email" ? "email-address" : scene === "code" ? "number-pad" : "default"} />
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
  field: { height: 48, borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,.36)", backgroundColor: "rgba(20,19,23,.9)", color: "#f5f5f5", paddingHorizontal: 18, fontSize: 17 },
  button: { height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  main: { backgroundColor: "#f5f5f5" },
  quiet: { borderWidth: 1, borderColor: "rgba(255,255,255,.36)", backgroundColor: "rgba(11,10,13,.28)" },
  label: { fontSize: 16, fontWeight: "700" },
});
