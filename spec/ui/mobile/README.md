# Phone app rules

What someone changing the phone app has to know about where it runs, and can't get from the code or its tests. The live app is `apps/mobile/frapp`. Its routes and links are in [`navigation.md`](navigation.md), rules held to one screen in [`screens.md`](screens.md), and rules that cross screens in [`patterns.md`](patterns.md). How it looks and answers a touch is [`frapp-ui.md`](../design-system/frapp-ui.md) and the [`rulebook`](../../../.claude/skills/ui-development/rulebook.md). The old text is in Git history at `d12b766`.

## Run paths: Expo Go vs EAS

Development runs in Expo Go. Members run store builds. Expo Go lacks some native packages, and an older store build lacks the ones added after it while still taking new JavaScript over the air. So:

- A package that isn't in every one of those is imported only through its own module, which checks where it is running first. Lint refuses a direct import and names the module to use.
- Not in Expo Go, where importing them crashes it: `expo-notifications`, `@react-native-google-signin/google-signin`, `expo-speech-recognition` and `react-native-keyboard-controller`. `expo-audio` is in Expo Go, but without the background recording the meeting recorder needs.
- In Expo Go, but missing from older store builds: `expo-media-library`, `expo-video` and `react-native-webview`. They look safe to import directly and are not.
- The app's own native code (`apps/mobile/modules`) is never in Expo Go or the web preview. Each module's `index` answers whether this phone has it, and the screen asks before drawing anything that needs it.
- `expo-apple-authentication` has a module because importing it breaks the web export.
- Without the package, the screen still works: the control isn't drawn, says why, or falls back to something that runs everywhere. It is never a dead screen.
- Checking before a `require()` is not enough. `npx expo export --platform web` loads a required package before any check can run, and fails with `__fbBatchedBridgeConfig is not set`. Put the `require` in `<module>.native.ts`, beside a `<module>.ts` that returns `null`. `apps/mobile/lib/notifications/push-module.ts` is the example to copy.
- `lib/keyboard.tsx` has no such split, and may write `typeof import`, only because its package ships a web version that touches nothing native. Don't copy it for another package.
- Never write `typeof import("<package>")` for any other of these packages, even in a type. It puts the package back into the web export. Declare the parts the app uses instead.
- The web view keeps `originWhitelist` open and checks each address in `onShouldStartLoadWithRequest`. This looks unsafe and isn't: the library hands an address that is off the list to the phone to open before the app can refuse it.
- Storage stays on AsyncStorage while development runs in Expo Go, because the faster MMKV needs a native build.
