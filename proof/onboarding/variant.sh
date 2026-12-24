#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only, for one experiment.
#   chat-with | chat-without   the app stops for 3 s as the keyboard opens, with and without #9029's fix
#   letgo-now                  who has the keyboard at each step, as it is
set -euo pipefail
python3 - "$1" <<'P'
import sys
v=sys.argv[1]
def ed(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
L='apps/mobile/app/_layout.tsx'; T='node_modules/react-native/Libraries/Components/TextInput/'
ed(T+'TextInput.js',("        TextInputState.unregisterInput(inputRefValue);\n","        TextInputState.unregisterInput(inputRefValue);\n        console.log('FILM field gone, focused: ' + String(TextInputState.currentlyFocusedInput() === inputRefValue));\n"))
ed(T+'TextInputState.js',("  if (currentlyFocusedInputRef === textField && textField != null) {\n    blurInput(textField);\n","  console.log('FILM blur asked, focused: ' + String(currentlyFocusedInputRef === textField && textField != null));\n  if (currentlyFocusedInputRef === textField && textField != null) {\n    blurInput(textField);\n"))
if v.startswith('chat'):
    ed(L,('import { fontFaces } from "@/frapp/theme";','import { fontFaces } from "@/frapp/theme";\nimport { Keyboard as FilmKeyboard } from "react-native";\nFilmKeyboard.addListener("keyboardDidShow", () => { console.log("FILM keyboard up"); setTimeout(() => { const from = Date.now(); while (Date.now() - from < 3000); console.log("FILM stalled 3 s"); }, 150); });\n'))
if v=='chat-without': ed(L,('import "@/lib/keep-animated-places";\n',''))
P
git diff --stat; git -C . diff apps/mobile | head -60
