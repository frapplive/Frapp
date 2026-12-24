#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only. Sign-in then walks itself
# from the email to its code, once for each way of handing the keyboard over, and says what it hears.
set -euo pipefail
python3 - <<'P'
def ed(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
S='apps/mobile/frapp/start/'
open('apps/mobile/lib/film-keys.ts','w').write('''
import { useEffect, useState } from "react";
import { Keyboard } from "react-native";
export type Way = { name: string; relay?: number; noOtc?: boolean; keys?: string; plainEmail?: boolean; jsFocus?: boolean; seen?: boolean; keepSize?: boolean; textEmail?: boolean };
const WAYS: Way[] = [
  { name: "base" }, { name: "base-again" }, { name: "relay-6s", relay: 6000 }, { name: "relay-none", relay: -1 },
  { name: "no-one-time-code", noOtc: true }, { name: "plain-email", plainEmail: true }, { name: "plain-both", plainEmail: true, noOtc: true },
  { name: "same-keys", keys: "email-address" }, { name: "text-to-text", keys: "default", noOtc: true, plainEmail: true, textEmail: true },
  { name: "js-focus", jsFocus: true }, { name: "seen", seen: true }, { name: "keeps-size", keepSize: true },
  { name: "relay-6s-js-focus", relay: 6000, jsFocus: true }, { name: "base-last" },
];
export const film: { way: Way } = { way: WAYS[0]! };
const from = Date.now();
export function say(what: string) {
  void fetch("http://localhost:3099/" + encodeURIComponent(((Date.now() - from) / 1000).toFixed(3) + " [" + film.way.name + "] " + what)).catch(() => undefined);
}
for (const name of ["keyboardWillShow", "keyboardDidShow", "keyboardWillHide", "keyboardDidHide", "keyboardWillChangeFrame"] as const)
  Keyboard.addListener(name, (e) => say(name + " y=" + e.endCoordinates.screenY + " h=" + e.endCoordinates.height + " in " + e.duration));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
export function useFilm(flow: any): any {
  const [at, setAt] = useState<{ stage: string; doing: string | null }>({ stage: "ways", doing: null });
  useEffect(() => {
    let on = true;
    void (async () => {
      say("mounted");
      await wait(25000);
      for (const way of WAYS) {
        if (!on) return;
        film.way = way;
        say("EMAIL"); setAt({ stage: "email", doing: null }); await wait(9000);
        say("SENDING"); setAt({ stage: "email", doing: "email" }); await wait(1200);
        say("CODE"); setAt({ stage: "code", doing: null }); await wait(9000);
        say("WAYS"); setAt({ stage: "ways", doing: null }); await wait(4000);
      }
      say("THE END");
    })();
    return () => { on = false; };
  }, []);
  return { ...flow, ...at, email: "rusty.film@example.com", sent: { to: "rusty.film@example.com", confirm: false }, seconds: 55, error: null, code: "" };
}
''')
ed(S+'sign-in-steps.tsx',
 ('export function SignInSteps({\n  flow,','export function SignInSteps({\n  flow: real,'),
 ('  const { stage } = flow;\n  const says','  const flow = useFilm(real) as SignInFlow;\n  const { stage } = flow;\n  const says'),
 ('import { FieldRelay, Stage } from "./stage";','import { FieldRelay, Stage } from "./stage";\nimport { film, say, useFilm } from "@/lib/film-keys";'),
 ('          autoComplete="email"\n          keyboardType="email-address"\n          textContentType={withPassword ? "username" : "emailAddress"}',
  '          autoComplete={film.way.plainEmail ? "off" : "email"}\n          keyboardType={film.way.textEmail ? "default" : "email-address"}\n          textContentType={film.way.plainEmail ? "none" : "emailAddress"}\n          onFocus={() => say("email focus")}\n          onBlur={() => say("email blur")}'))
ed(S+'stage.tsx',
 ('import { Shade } from "./shade";','import { Shade } from "./shade";\nimport { film, say } from "@/lib/film-keys";'),
 ('if (at !== now) setRunning({ now: at, last: now });','if (at !== now) setRunning({ now: at, last: film.way.relay === -1 ? null : now });'),
 ('      () => setRunning((running) => ({ ...running, last: null })),\n      timing.fieldRelay,','      () => { say("the last field goes"); setRunning((running) => ({ ...running, last: null })); },\n      film.way.relay ?? timing.fieldRelay,'),
 ('style={step === at ? styles.aside : styles.leaving}','style={step === at ? styles.aside : film.way.keepSize ? [styles.leaving, { height: undefined, overflow: "visible" as const }] : styles.leaving}'),
 ('    if (!typed) Keyboard.dismiss();','    if (!typed) { say("dismissed"); Keyboard.dismiss(); }'))
ed('apps/mobile/frapp/ui/code-boxes.tsx',
 ('import { useAccent, useUi } from "./provider";','import { useAccent, useUi } from "./provider";\nimport { film, say } from "@/lib/film-keys";'),
 ('  const field = useRef<TextInput>(null);','  const field = useRef<TextInput>(null);\n  useEffect(() => { if (film.way.jsFocus) { const t = setTimeout(() => { say("focus asked"); field.current?.focus(); }, 60); return () => clearTimeout(t); } return undefined; }, []);'),
 ('        autoFocus={autoFocus}\n        keyboardType="number-pad"','        autoFocus={autoFocus && !film.way.jsFocus}\n        keyboardType={(film.way.keys ?? "number-pad") as "number-pad"}'),
 ('        {...ONE_TIME_CODE_AUTOFILL}','        {...(film.way.noOtc ? { textContentType: "none" as const, autoComplete: "off" as const } : ONE_TIME_CODE_AUTOFILL)}'),
 ('onFocus={() => setFocused(true)}','onFocus={() => { say("code focus"); setFocused(true); }}'),
 ('onBlur={() => setFocused(false)}','onBlur={() => { say("code blur"); setFocused(false); }}'),
 ('style={styles.field}','style={film.way.seen ? [styles.field, { opacity: 1, color: "transparent" }] : styles.field}'))
P
git diff --stat
