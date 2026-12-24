#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only, so the app walks itself (drive.ts).
set -euo pipefail
cp proof/onboarding/drive.ts apps/mobile/lib/film-drive.ts
cat > apps/mobile/lib/film-start.ts <<'T'
import { Keyboard } from "react-native";
import { router } from "expo-router";
import { drive } from "./film-drive";
const from = Date.now();
const say = (what: string) => void fetch("http://localhost:3099/say/" + encodeURIComponent(((Date.now() - from) / 1000).toFixed(2) + " " + what)).catch(() => undefined);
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
P
git diff --stat
