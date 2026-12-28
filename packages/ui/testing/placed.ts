import type { ReactTestInstance } from "react-test-renderer";
import type { Look } from "../src/look/look";
import { cssOf } from "../src/look/web-css";

/**
 * Whatever a web drawing lays over something has to find it. Web places a
 * part only when its look lays one over another, so a play mark over a
 * picture that isn't placed stands in the middle of the whole message.
 */

const looks = import.meta.glob<Record<string, Look>>("../src/*/*.look.ts", {
  eager: true,
});

/** Each look class that says where it stands: `.ui-face-dot` is `absolute`. */
const STANDS = new Map(
  Object.values(looks).flatMap((module) =>
    [
      ...cssOf(Object.values(module)[0]!).matchAll(
        /^ {2}\.(ui-[\w-]+) \{([^}]*)\}/gm,
      ),
    ].flatMap(([, name, rule]) => {
      const at = /position: (\w+)/.exec(rule!)?.[1];
      return at ? [[name!, at] as const] : [];
    }),
  ),
);

/** A control's reach is written so that a class of its own wins over it. */
const PLACES = /^fr:(?:\[:where\(&\)\]:)?(relative|absolute|fixed|sticky)$/;
/** Its own `::before` or `::after`, laid over itself. */
const OWN_LAYER = /^fr:(?:[\w-]+:)*(?:before|after):absolute$/;

const wornBy = ({ props: { className } }: ReactTestInstance) =>
  String(className ?? "").split(" ");
const standsOf = (worn: readonly string[]) =>
  worn.flatMap((name) => PLACES.exec(name)?.[1] ?? STANDS.get(name) ?? []);

export function refuseAstray(root: ReactTestInstance) {
  for (const at of root.findAll(({ type }) => typeof type === "string")) {
    const worn = wornBy(at);
    const layer = worn.some((name) => OWN_LAYER.test(name));
    if (!layer && !standsOf(worn).includes("absolute")) continue;
    const holders = layer ? [worn] : [];
    for (let up = at.parent; up; up = up.parent) {
      if (typeof up.type === "string") holders.push(wornBy(up));
    }
    // A drawing that is laid over whatever the caller gives it has no holder.
    if (holders.length && !holders.some((over) => standsOf(over).length)) {
      throw new Error(
        `Nothing holds what ${worn[0]} lays over ${holders[0]![0]}: add fr:relative`,
      );
    }
  }
}
