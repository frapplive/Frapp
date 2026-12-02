import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { FacePaint } from "@/frapp/face-paint";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { PreviewGate } from "@/frapp/preview-gate";

/**
 * The new Frapp (cutover, #6440). Its pages live under `/x` and are served at
 * their real URLs only to an account previewing it (`frapp/preview.js`,
 * `spec/ui/cutover.md`). Everything under here comes from `frapp/`, never
 * from the current app's components (dependency-cruiser `new-ui-no-legacy`).
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <PreviewGate>
      <FacePaint>
        <FrappShell>{children}</FrappShell>
      </FacePaint>
    </PreviewGate>
  );
}
