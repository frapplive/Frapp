import { webLook } from "../look/web";
import type { RoleDotLook } from "./role-dot.look";
import { roleDotDrawn, type RoleDotProps } from "./role-dot.model";

const uiClass = webLook<RoleDotLook>("role-dot");

/** A role's color, as the dot before its name. */
export function RoleDot(props: RoleDotProps) {
  const { picks, style } = roleDotDrawn(props);
  return (
    <span aria-hidden="true" className={uiClass("dot", picks)} style={style} />
  );
}
