#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only, so the app walks itself (drive.ts).
set -euo pipefail
cp proof/onboarding/drive.ts apps/mobile/lib/film-drive.ts
cat > apps/mobile/lib/film-start.ts <<'T'
import { Keyboard } from "react-native";
import { router } from "expo-router";
import { drive } from "./film-drive";
const from = Date.now();
const say = ((globalThis as any).__say = (what: string) => void fetch("http://localhost:3099/say/" + encodeURIComponent(((Date.now() - from) / 1000).toFixed(2) + " " + what)).catch(() => undefined));
for (const name of ["keyboardWillShow", "keyboardWillHide"] as const)
  Keyboard.addListener(name, (e) => say("   " + name + " to " + e.endCoordinates.screenY));
setTimeout(() => {
  void fetch("http://localhost:3099/walk").then((r) => r.text()).then((walk) =>
    drive(walk, { film: () => (globalThis as any).__film ?? { press: new Map(), fields: new Map() }, say, go: (path) => router.push(path as never) }));
}, 1000);
T
python3 - <<'P'
def ed(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
R='node_modules/react-native/Libraries/Components/'
ed(R+'Pressable/Pressable.js',
 ('  const eventHandlers = usePressability(config);\n','''  const eventHandlers = usePressability(config);
  const filmKey = useRef({});
  React.useEffect(() => {
    const film = (global.__film ??= {press: new Map(), fields: new Map()});
    film.press.set(filmKey.current, {
      label: accessibilityLabel,
      onPress,
      held: disabled === true || _accessibilityState.disabled === true,
      show: on => shouldUpdatePressed && setPressed(on),
    });
  });
  React.useEffect(() => {
    const key = filmKey.current;
    return () => { global.__film.press.delete(key); };
  }, []);
'''))
ed(R+'TextInput/TextInput.js',
 ('  let textInput = null;\n\n  const multiline = props.multiline ?? false;','''  const filmKey = useRef({});
  React.useEffect(() => {
    const film = (global.__film ??= {press: new Map(), fields: new Map()});
    film.fields.set(filmKey.current, {
      label: props['aria-label'] ?? props.accessibilityLabel,
      value: text ?? '',
      change: next => props.onChangeText && props.onChangeText(next),
      submit: () => {
        props.onSubmitEditing && props.onSubmitEditing({nativeEvent: {text: text ?? ''}});
        if (props.multiline !== true && (props.submitBehavior == null || props.submitBehavior === 'blurAndSubmit')) {
          inputRef.current && inputRef.current.blur();
        }
      },
      focus: () => inputRef.current && inputRef.current.focus(),
      focused: () => inputRef.current != null && TextInputState.currentlyFocusedInput() === inputRef.current,
    });
  });
  React.useEffect(() => {
    const key = filmKey.current;
    return () => { global.__film.fields.delete(key); };
  }, []);

  let textInput = null;

  const multiline = props.multiline ?? false;'''))
ed('apps/mobile/frapp/house/house.tsx',('        case "drawn":\n','        case "drawn":\n          (globalThis as any).__houseDrawn = true;\n'))
ed('apps/mobile/app/_layout.tsx',('import { fontFaces } from "@/frapp/theme";','import { fontFaces } from "@/frapp/theme";\nimport "@/lib/film-start";'))
# Said by the app itself, to find out why signing in stops at the list and the channels never tick.
L='(globalThis as any).__say?.'
ed('apps/mobile/lib/chat/last-channel.ts',
 ('export function launchFromSignIn(): void {\n','export function launchFromSignIn(): void {\n  '+L+'("DBG launchFromSignIn");\n'),
 ('export function claimLaunchJump(now: number = Date.now()): boolean {\n','export function claimLaunchJump(now: number = Date.now()): boolean {\n  '+L+'(`DBG claim owed ${launchJumpOwed} tapped ${launchTapped} age ${now - launchStartedAt} tap ${hasLaunchNotificationTap()}`);\n'),
 ('export function standAsideForLanding(): void {\n','export function standAsideForLanding(): void {\n  '+L+'("DBG standAsideForLanding");\n'),
 ('export function standAsideForTap(): void {\n','export function standAsideForTap(): void {\n  '+L+'("DBG standAsideForTap");\n'))
ed('apps/mobile/frapp/chat/launch-channel.ts',
 ('  const listAnswered = channels.isSuccess;\n','  const listAnswered = channels.isSuccess;\n  useEffect(() => { const id = Math.random().toString(36).slice(2, 6); '+L+'(`DBG chat tab ${id} mounts focused ${focused} holding ${holding} list ${listAnswered}`); return () => '+L+'(`DBG chat tab ${id} goes`); }, []);\n'),
 ('    if (!listAnswered || !viewerId) return;\n','    '+L+'(`DBG jump effect list ${listAnswered} viewer ${!!viewerId} focused ${focused}`);\n    if (!listAnswered || !viewerId) return;\n'),
 ('      if (target && inFront.current) openRef.current(target);','      '+L+'(`DBG target ${target} inFront ${inFront.current}`);\n      if (target && inFront.current) openRef.current(target);'))
ed('apps/mobile/frapp/start/start-layout.tsx',
 ('  useEffect(() => {\n    if (goes) onGoes?.();','  '+L+'(`DBG start draws goes ${goes} to ${to} opens ${opens} open ${open} in ${isAppIn} late ${isLate}`);\n  useEffect(() => { '+L+'("DBG start mounts"); return () => '+L+'("DBG start goes"); }, []);\n  useEffect(() => {\n    if (goes) onGoes?.();'))
ed('apps/mobile/app/(app)/_layout.tsx',
 ('  const address = screenAddress(pathname, params);\n','  const address = screenAddress(pathname, params);\n  '+L+'(`DBG app layout draws ${status} at ${pathname}`);\n  useEffect(() => { '+L+'("DBG app layout mounts"); return () => '+L+'("DBG app layout goes"); }, []);\n'))
ed('packages/hooks/src/use-found-flow.ts',
 ('  const link = useFoundingLink(open, calls.joinUrl);\n','  const link = useFoundingLink(open, calls.joinUrl);\n  const dbg = `DBG found step ${step} made ${madeId} active ${activeChapterId} channels ${channels.status} ${channels.fetchStatus} fails ${channels.failureCount} link ${link.state} ticked ${ticked}`;\n  useEffect(() => { '+L+'(dbg); }, [dbg]);\n'))
ed('node_modules/expo-router/build/link/Redirect.js',('                router.replace(href,','                globalThis.__say?.("DBG redirect to " + JSON.stringify(href));\n                router.replace(href,'))
P
git diff --stat
