import type { ReactTestRenderer } from "react-test-renderer";
import { Screen } from "@/frapp/ui/screen";

/**
 * The list a drawn screen keeps the scroll of (`Screen`'s `keep`), or
 * `undefined`. That it is put back is `frapp/ui/screen.spec.tsx`'s.
 */
export const keptList = (tree: ReactTestRenderer): string | undefined =>
  tree.root.findByType(Screen).props.keep;
