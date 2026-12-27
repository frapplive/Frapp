import type { StatusGlyphProps } from "./status.model";

/** Every way a thing can stand, and the color either drawing shows it in. */
export const statusStates: Record<
  string,
  { props: StatusGlyphProps; stroke: "ok" | "warn" | "bad" | "textFaint" }
> = {
  "here, or approved": { props: { status: "done" }, stroke: "ok" },
  "waiting for approval": { props: { status: "waiting" }, stroke: "warn" },
  late: { props: { status: "late" }, stroke: "warn" },
  excused: { props: { status: "excused" }, stroke: "textFaint" },
  missed: { props: { status: "absent" }, stroke: "bad" },
  "maybe someone here already": {
    props: { status: "duplicate" },
    stroke: "warn",
  },
  "on a face's corner": {
    props: { status: "waiting", size: "badge" },
    stroke: "warn",
  },
  "beside a page's own words": {
    props: { status: "done", size: "large" },
    stroke: "ok",
  },
};
