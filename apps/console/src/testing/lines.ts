import type { HealthData, HealthLine } from "../../web/routes.js";

/**
 * Health's lines as one text a spec reads (#7183): `[symbol] word|label|value` per line, one per row. The lines are
 * data now (web/routes.ts `HealthLine`), so a spec says what it expects of each in the order the page shows it.
 */
export const shown = (lines: HealthLine | readonly HealthLine[] | null) => (lines === null ? "" : [lines].flat().map((line) => `[${line.symbol}] ${line.word}|${line.label}|${line.value}`).join("\n"));

/** Overview's console lines and checks, as `shown` writes them, from a read of `/health.json`. */
export const overviewText = (data: HealthData) => shown([...data.console.lines, ...(data.checks ? [data.checks] : [])]);
