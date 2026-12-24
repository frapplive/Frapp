#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only, for one experiment.
#   stall-with | stall-without    the app stops for 3 s as the keyboard opens, with and without #9029's fix
#   letgo-a | letgo-b | letgo-c   who puts the keyboard away when a typed step gives way to one with nothing to type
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
if v.startswith('stall'):
    ed(L,('import { fontFaces } from "@/frapp/theme";','import { fontFaces } from "@/frapp/theme";\nimport { Keyboard as FilmKeyboard } from "react-native";\nFilmKeyboard.addListener("keyboardDidShow", () => { console.log("FILM keyboard up"); setTimeout(() => { const from = Date.now(); while (Date.now() - from < 3000); console.log("FILM stalled 3 s"); }, 150); });\n'))
if v=='stall-without': ed(L,('import "@/lib/keep-animated-places";\n',''))
N='apps/mobile/frapp/start/name-step.tsx'
if v=='letgo-b': ed(N,('    if (ready && !doing) onAction();','    if (ready && !doing) { FilmKeyboard.dismiss(); requestAnimationFrame(() => requestAnimationFrame(onAction)); }'),('import { StyleSheet, Text, type TextInput, View } from "react-native";','import { Keyboard as FilmKeyboard, StyleSheet, Text, type TextInput, View } from "react-native";'))
if v=='letgo-c': ed(N,('    if (ready && !doing) onAction();','    if (ready && !doing) { FilmKeyboard.dismiss(); setTimeout(onAction, 400); }'),('import { StyleSheet, Text, type TextInput, View } from "react-native";','import { Keyboard as FilmKeyboard, StyleSheet, Text, type TextInput, View } from "react-native";'))
P
git diff --stat; git -C . diff apps/mobile | head -60
