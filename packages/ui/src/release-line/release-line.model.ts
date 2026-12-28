import {
  releaseNoteChangeMeta,
  type ReleaseNoteChange,
} from "@repo/validation";

export type ReleaseLineProps = {
  change: Pick<ReleaseNoteChange, "place" | "line">;
  /** The latest update brought it. */
  fresh?: boolean;
  /** It is a row of a `Group`. */
  grouped?: boolean;
};

/** Said before one the latest update brought, whose weight says it to an eye. */
export const FRESH = "New: ";

export const releaseLineDrawn = ({
  change: { place, line },
  fresh,
  grouped,
}: ReleaseLineProps) =>
  ({
    /** The part of the app it is in: "Chat, Phone". */
    where: releaseNoteChangeMeta(line, place),
    on: grouped ? "group" : undefined,
    ink: fresh ? "fresh" : undefined,
  }) as const;
