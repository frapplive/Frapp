import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  KEPT_ALBUM_FIELDS,
  KEPT_FILE_FIELDS,
  KEPT_FOLDER_FIELDS,
  KEPT_LIST_EXTRAS,
} from "./kept-lists";
import { KEPT_ROW_SHAPE } from "./kept-rows";
import { HOME_PARTS } from "./kept-shell";
import {
  KEPT_ARRANGEMENT_FIELDS,
  KEPT_CATEGORY_FIELDS,
  KEPT_CHAPTER_FIELDS,
  KEPT_SHELL_PARTS,
} from "./kept-shell-parts";
import { KEPT_EVENT_LIST_FIELDS } from "./use-events";
import { KEPT_EXTENSION_FIELDS, KEPT_TASK_FIELDS } from "./kept-tasks";

type Schema = {
  type?: string;
  format?: string;
  nullable?: boolean;
  enum?: unknown[];
  $ref?: string;
  allOf?: Schema[];
  items?: Schema;
  additionalProperties?: boolean | Schema;
  properties?: Record<string, Schema>;
  required?: string[];
};

const { schemas } = (
  JSON.parse(
    readFileSync(resolve(__dirname, "../../../apps/api/openapi.json"), "utf8"),
  ) as { components: { schemas: Record<string, Schema> } }
).components;

/** A field as the contract types it, its wording left out. */
function typeOf(schema: Schema | undefined): string {
  if (!schema) return "not in the contract";
  const none = schema.nullable ? " or null" : "";
  const inner = schema.$ref ?? schema.allOf?.[0]?.$ref;
  if (inner) {
    const name = inner.split("/").at(-1)!;
    return `${name} ${JSON.stringify(fieldsOf(name))}${none}`;
  }
  if (schema.enum) return `${schema.enum.join(" | ")}${none}`;
  if (schema.items) return `list of ${typeOf(schema.items)}${none}`;
  if (schema.properties)
    return `${JSON.stringify(propertiesOf(schema))}${none}`;
  if (typeof schema.additionalProperties === "object")
    return `each ${typeOf(schema.additionalProperties)}${none}`;
  return `${schema.type ?? "anything"}${none}`;
}

function propertiesOf(
  schema: Schema,
  only: readonly string[] = Object.keys(schema.properties ?? {}),
): Record<string, string> {
  return Object.fromEntries(
    [...only]
      .sort()
      .map((field) => [
        schema.required?.includes(field) ? field : `${field}?`,
        typeOf(schema.properties?.[field]),
      ]),
  );
}

function fieldsOf(name: string, only?: readonly string[]) {
  const schema = schemas[name];
  if (!schema) throw new Error(`${name} is not in the contract`);
  return propertiesOf(schema, only);
}

/**
 * A device draws what an earlier version of the app kept (`kept-rows.ts`), so
 * a kept answer must still be one this version can read.
 *
 * Failing? A kept answer's fields changed. Raise `KEPT_ROW_SHAPE` by one, then
 * run this spec with `-u`. Updating the snapshot alone would let the app draw
 * an old answer it can't read. A part added for the first time needs no raise:
 * no earlier version kept one.
 */
describe("the shape of what a device keeps", () => {
  it("covers every read that is kept: add a new one to the test below", () => {
    expect(KEPT_SHELL_PARTS.map((part) => part.name).sort()).toEqual([
      "ai",
      "albums",
      "arrangement",
      "categories",
      "chapter",
      "documents",
      "events",
      "permissions",
      "roles",
      "roster",
      "stars",
      "tasks",
    ]);
  });

  it("is the one KEPT_ROW_SHAPE names (raise it, then run with -u)", () => {
    expect({
      shape: KEPT_ROW_SHAPE,
      roster: fieldsOf("MemberRosterEntryDto"),
      chapter: fieldsOf("CurrentChapterResponseDto", KEPT_CHAPTER_FIELDS),
      events: fieldsOf("EventResponseDto", KEPT_EVENT_LIST_FIELDS),
      permissions: fieldsOf("MyPermissionsDto", ["permissions"]),
      roles: fieldsOf("ChapterMembershipSummaryDto", ["role_ids"]),
      arrangement: fieldsOf("ChatSidebarDto", KEPT_ARRANGEMENT_FIELDS),
      // The contract doesn't describe these reads' answers.
      folders: [...KEPT_FOLDER_FIELDS, ...KEPT_LIST_EXTRAS.folder].sort(),
      files: [...KEPT_FILE_FIELDS, ...KEPT_LIST_EXTRAS.file].sort(),
      albums: [...KEPT_ALBUM_FIELDS, ...KEPT_LIST_EXTRAS.album].sort(),
      stars: ["document_ids", "folder_ids"],
      tasks: [...KEPT_TASK_FIELDS, ...KEPT_EXTENSION_FIELDS].sort(),
      categories: [...KEPT_CATEGORY_FIELDS].sort(),
      // Whether the server has AI: yes or no, not a field of the answer.
      ai: "boolean",
      // The app's own rows, which are checked as they are read.
      home: HOME_PARTS,
    }).toMatchSnapshot();
  });
});
