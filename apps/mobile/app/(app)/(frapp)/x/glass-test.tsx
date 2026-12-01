import { GlassTest } from "@/frapp/dev/glass-test";

/**
 * The glass test (#3545): measures on a real phone whether the new Frapp's
 * glass bars can blur what scrolls under them. Preview only, and deleted once
 * it has its answer.
 */
export default function NewFrappGlassTest() {
  return <GlassTest />;
}
