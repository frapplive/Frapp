import { TestScreenGate } from "@/frapp/dev/test-screen-gate";
import { Gallery } from "@/frapp/gallery/gallery";

/**
 * The new Frapp's component gallery on the phone (cutover Stage 1, #6446):
 * every component in every state. A developer's workbench, reached from the
 * Profile tab's gear on a build for development; anyone else is sent home
 * (#8191).
 */
export default function NewFrappGallery() {
  return (
    <TestScreenGate>
      <Gallery />
    </TestScreenGate>
  );
}
