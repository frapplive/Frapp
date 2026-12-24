"use client";

import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { MadeRows } from "../made-rows";
import { Stage } from "../stage";
import { Says } from "../words";

/**
 * The chapter being made: a row for each thing it gets, ticked when it has it,
 * while the room gains something for each. There is nothing to press, it goes
 * on by itself, and the browser's Back does nothing: there may be a chapter a
 * moment later.
 */
export function SettingUpStep({ flow }: { flow: FoundFlow }) {
  const title = START_WORDS.settingUp(flow.name);
  return (
    <Stage step="setting-up" label={title} view={flow.house} browserBack="stay">
      <Says title={title} />
      <MadeRows rows={flow.rows} />
    </Stage>
  );
}
