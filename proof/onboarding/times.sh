#!/usr/bin/env bash
# Throwaway, never merged: patches this checkout, on the runner only, so the app says when each part of signing back in happens.
set -euo pipefail
python3 - <<'P'
def ed(p,*prs):
    s=open(p).read()
    for a,b in prs:
        assert s.count(a)==1,(p,a,s.count(a)); s=s.replace(a,b)
    open(p,'w').write(s)
S='packages/house-scene/src/'
ed(S+'scene.ts',("    this.paint();\n    if (gap)","    this.paint();\n    if (director.place === 'through') (this.tell as (e: unknown) => void)({ type: 'film', at: Date.now(), gap: Math.round(gap), door: +this.parts.state.door.toFixed(2), dash: +this.parts.state.dash.toFixed(2), density: stage.density });\n    if (gap)"),
  ('      case "view":\n        this.director.show(command.view);','      case "view":\n        (this.tell as (e: unknown) => void)({ type: "film", at: Date.now(), heard: command.view.place });\n        this.director.show(command.view);'))
ed('apps/mobile/frapp/house/house.tsx',('        const event = readHouseEvent(nativeEvent.data);','        if (/"film"|"settled"/.test(nativeEvent.data)) console.log("FILM page " + (Date.now() % 100000) + " " + nativeEvent.data);\n        const event = readHouseEvent(nativeEvent.data);'),
  ('            web.current?.injectJavaScript(houseScript(commands)),','            { if (JSON.stringify(commands).includes("through")) console.log("FILM told " + Date.now()); web.current?.injectJavaScript(houseScript(commands)); },'))
ed('apps/mobile/frapp/house/house.tsx',('        fadeDuration={0}\n','        fadeDuration={0}\n        onLoad={() => console.log("FILM picture of " + of + " " + Date.now())}\n'))
ed('apps/mobile/frapp/start/start-layout.tsx',('    if (!opens) return;\n','    if (!opens) return;\n    console.log("FILM opens " + Date.now());\n'),
  ('  useEffect(() => {\n    if (goes) onGoes?.();','  useEffect(() => {\n    console.log("FILM goes=" + goes + " open=" + open + " appIn=" + isAppIn + " late=" + isLate + " " + Date.now());\n    if (goes) onGoes?.();'))
P
git diff --stat
