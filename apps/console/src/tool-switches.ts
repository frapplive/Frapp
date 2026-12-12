/**
 * The read tools' switches (#7762): the tools that read Sentry, PostHog and the console's own records
 * (tools-reads.ts) are on for every connected account, and the owner can switch one family off for one person on
 * Settings › Read tools. A family switched off is left out of that person's tool list (agent-mcp.ts) and refuses a
 * call that names it anyway (tool-kit.ts). Keyed by the person: every Claude account they connect acts for them.
 */

import { audit, type Actor } from "./audit.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid } from "./github-act.js";

export const READ_FAMILIES = ["sentry", "analytics", "records"] as const;
export type ReadFamily = (typeof READ_FAMILIES)[number];
export const isReadFamily = (value: string): value is ReadFamily => (READ_FAMILIES as readonly string[]).includes(value);

/** Each family in words, for Settings and for a refusal. */
export const FAMILY_WORD: Record<ReadFamily, string> = { sentry: "Sentry", analytics: "PostHog", records: "Console records" };

/** What a call of a switched-off family is told. */
export const SWITCHED_OFF = (family: ReadFamily) => `The owner switched the ${FAMILY_WORD[family]} read tools off for you, on Settings › Read tools. Nothing was read.`;

/** The families switched off for one person. */
export async function switchedOff(db: Db, githubId: number): Promise<Set<ReadFamily>> {
  const { rows } = await db.query<{ family: string }>("select family from console.tool_switches where github_id = $1", [githubId]);
  return new Set(rows.map((row) => row.family).filter(isReadFamily));
}

/** Every switch that is off, as "githubId family" keys, for Settings. */
export async function allSwitchedOff(db: Db): Promise<Set<string>> {
  const { rows } = await db.query<{ github_id: string | number; family: string }>("select github_id, family from console.tool_switches");
  return new Set(rows.map((row) => switchKey(Number(row.github_id), row.family)));
}

export const switchKey = (githubId: number, family: string) => `${githubId} ${family}`;

/** The name a switch has in Settings' form: `reads_<github id>_<family>`. */
export const switchField = (githubId: number, family: ReadFamily) => `reads_${githubId}_${family}`;

/**
 * Sets every person's switches at once, as Settings' form sends them (1 on, 0 off). Only the owner may; a person or a
 * family the form names that is not one is refused, and the write is audited.
 */
export async function setSwitches(db: Db, by: Actor & { owner: boolean }, people: readonly { id: number }[], form: URLSearchParams, now: Date): Promise<void> {
  if (!by.owner) throw new NotAllowed("Only the owner changes the console's settings.");
  const off: { githubId: number; family: ReadFamily }[] = [];
  for (const [name, value] of form) {
    const field = /^reads_(\d{1,20})_([a-z]+)$/.exec(name);
    if (!field) continue;
    const githubId = Number(field[1]);
    const family = field[2] as string;
    if (!isReadFamily(family) || !people.some((person) => person.id === githubId)) throw new NotValid("That switch is not one of Settings' read tools.");
    if (value !== "1" && value !== "0") throw new NotValid("A read tool is On or Off.");
    if (value === "0") off.push({ githubId, family });
  }
  await db.transaction(async (tx) => {
    await tx.query("delete from console.tool_switches");
    for (const one of off) await tx.query("insert into console.tool_switches (github_id, family, off_by_login, off_at) values ($1, $2, $3, $4)", [one.githubId, one.family, by.login, now]);
  });
  await audit(db, "settings_set", by, { read_tools_off: off.map((one) => switchKey(one.githubId, one.family)).join(", ") || "none" });
}
