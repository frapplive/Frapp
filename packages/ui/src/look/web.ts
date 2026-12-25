import { partClass, pickClass } from "./class-name";
import type { Look, Picks } from "./look";

type NameOf<L> = L extends Look<infer N> ? N : never;
type VariantsOf<L> = L extends { variants: infer V extends Look["variants"] }
  ? V
  : never;
type PartOf<L> = L extends { parts: infer P } ? keyof P & string : never;

/**
 * A look on web: the classes a part wears, whose rules are in the folder's
 * generated `.css`. A drawing passes the look as a type (`webLook<typeof
 * chatCardLook>("chat-card")`), so a page loads names and no styles.
 *
 * `place` is a caller's `fr:` classes for where the part sits. The look's
 * rules are in the `components` layer and a class is in `utilities`, so a
 * class wins whatever the order.
 */
export function webLook<L extends Look>(name: NameOf<L>) {
  return (
    part: PartOf<L>,
    picks: Picks<VariantsOf<L>> = {},
    place?: string,
  ): string => {
    const at = partClass(name, part);
    const classes = [at];
    for (const [variant, option] of Object.entries(picks))
      if (option) classes.push(pickClass(at, variant, option));
    if (place) classes.push(place);
    return classes.join(" ");
  };
}
