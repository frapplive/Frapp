import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every control the new web tree's components draw answers a finger across
 * the touch size, 44 (#6940; frapp-ui.md § Edges and heights, beside `touchReach`): it takes `REACH_CLASS`
 * (`packages/ui/src/focus`), or it is that big already. This reads the source, because
 * jsdom lays nothing out and matches no `pointer: coarse`.
 *
 * A control is an opening `<button`, `<a`, a checkbox or radio `<input`, or
 * a Radix trigger or item drawn as itself. It passes when its opening tag
 * names `REACH_CLASS`, a constant or function of the same file whose own
 * definition names it, or a class 44 or bigger. A trigger drawn `asChild`
 * passes on its child, which is checked where it is written. Text a person
 * types into (a field, a text area) is the field's height and is not a press.
 */
const UI = __dirname;
/** The ones both apps draw (`packages/ui`), as web draws them. */
const SHARED = join(UI, "../../../../packages/ui/src");

/** Classes that are 44 or more on the side that is pressed. */
const BIG_ENOUGH =
  /fr:(\S+:)?(size|h|min-h)-(touch|control-large|row|row-compact|row-large|composer|mark-large)\b/;

/**
 * Controls that are not given the reach, by file and a word their opening
 * tag carries, and why. A new control is never added here to pass: give it
 * `REACH_CLASS`.
 */
const WITHOUT_REACH: { file: string; marker: string; why: string }[] = [
  {
    file: "row.web.tsx",
    marker: "targetClass",
    why: "a row's whole width and height (44 or 52) through its stretched ::after",
  },
  {
    file: "radio.web.tsx",
    marker: "ROW_TARGET_CLASS",
    why: "a choice row: the row's own target, full width and a row tall",
  },
  {
    file: "radio.web.tsx",
    marker: '"picture"',
    why: "a choice made by its picture, far bigger than a finger",
  },
  {
    file: "month.web.tsx",
    marker: "dayClass",
    why: "a day in the month grid sits 36 from the next, edge to edge: a 44 box would take the neighbour's press; the whole cell is the target",
  },
  {
    file: "pane-header.tsx",
    marker: "back.onBack",
    why: "the back line's words, hidden from a screen reader; the back arrow beside it is an IconButton with the reach",
  },
  {
    file: "empty-place.web.tsx",
    marker: "PICTURE_TRACK",
    why: "an empty place's picture, 82 tall or more and hidden from a screen reader; the button beside it does the same",
  },
  {
    file: "card-press.web.tsx",
    marker: "{...worn}",
    why: "a meeting's ticket or a task's card: the whole of it is the target, 48 tall or more",
  },
  {
    file: "box.web.tsx",
    marker: "OVER_CLASSES",
    why: "a card's end with its box, as tall as the card: a reach past it would take the card's own press",
  },
  {
    file: "take.web.tsx",
    marker: "OVER_CLASS",
    why: "a card's gold button, as tall as the card: a reach past it would take the card's own press",
  },
  {
    file: "waiting-card.web.tsx",
    marker: "composer-card: open",
    why: "a card waiting in the message box: the whole of it is the target, with the pencil beside it",
  },
  {
    file: "waiting-picture.web.tsx",
    marker: "RETRY_CLASS",
    why: "a waiting photo's Try again: the whole tile, 64 square",
  },
  {
    file: "waiting-picture.web.tsx",
    marker: "composer-gif: change",
    why: "a waiting GIF: the whole picture, 48 or more a side",
  },
  {
    file: "gif-grid.web.tsx",
    marker: "TILE_CLASS",
    why: "a GIF to pick: the whole picture, 52 tall or more",
  },
  {
    file: "photo-viewer.web.tsx",
    marker: "THUMB_CLASS",
    why: "another photo of the message: 44 square by its look",
  },
  {
    file: "message-files.web.tsx",
    marker: 'uiClass("photo"',
    why: "a sent photo or GIF: the whole picture, 132 square among others",
  },
  {
    file: "message-files.web.tsx",
    marker: "download={name}",
    why: "a sent file: the whole row, 44 tall",
  },
  {
    file: "reply-quote.web.tsx",
    marker: "PRESS_CLASS",
    why: "a reply's quote: 44 tall, all of it upward",
  },
  {
    file: "chat-choice.web.tsx",
    marker: "ROW_CLASS",
    why: "a card's answer, as wide as the card and edge to edge with the next: a 44 box would take the neighbour's press",
  },
  {
    file: "time-answers.web.tsx",
    marker: "TIME_TRACKS.time",
    why: "a time's own words, three lines and 60 tall; the answers beside it take the reach",
  },
  {
    file: "byline.web.tsx",
    marker: "onOpen(",
    why: "a sender's name in its line, level with the time and over the words: a reach past it would take a press meant for them, and the face beside it does the same",
  },
  {
    file: "message-words.web.tsx",
    marker: "onOpen(",
    why: "someone named in a line of words: a reach past it would take the lines above and below",
  },
  {
    file: "message-words.web.tsx",
    marker: "noopener",
    why: "a link in a line of words: a reach past it would take the lines above and below",
  },
  {
    file: "link-card.web.tsx",
    marker: "CARD_TARGET_CLASS",
    why: "a link card's title: on a touch screen, the whole card",
  },
  {
    file: "link-card.web.tsx",
    marker: 'uiClass("picture"',
    why: "a link's whole picture, hidden from a screen reader; its title does the same",
  },
  {
    file: "link-card.web.tsx",
    marker: "onPlay",
    why: "a video's whole picture",
  },
  {
    file: "fold-line.web.tsx",
    marker: "uiClass(",
    why: "Show 3 more: as wide as the list and edge to edge with its rows: a 44 box would take the neighbour's press",
  },
  {
    file: "recap.web.tsx",
    marker: "LINE_CLASS",
    why: "a line of While you were away: 44 tall over a page, and in the sidebar edge to edge with the next",
  },
  {
    file: "notification.web.tsx",
    marker: "PRESS_CLASS",
    why: "a notification: the whole row, two lines and its face",
  },
  {
    file: "upvote.web.tsx",
    marker: "UPVOTE_TRACK",
    why: "a suggestion's upvote: 48 square by its look",
  },
  {
    file: "kind-tile.web.tsx",
    marker: "KIND_TILE_TRACK",
    why: "a kind of thing on the calendar: 44 tall or more by its look",
  },
  {
    file: "conversation-row.web.tsx",
    marker: "PRESS_CLASS",
    why: "a conversation: the whole row, 52 tall",
  },
  {
    file: "found-message.web.tsx",
    marker: "PRESS_CLASS",
    why: "a message a search found: the whole row, two lines or more and its face",
  },
  {
    file: "ask-suggestion.web.tsx",
    marker: "PRESS_CLASS",
    why: "a question to start with: the whole row, 48 tall",
  },
  {
    file: "album-tile.web.tsx",
    marker: "shapeClass",
    why: "an album: its whole cover",
  },
  {
    file: "find-card.web.tsx",
    marker: "ROW_CLASS",
    why: "a line of a card over the house: the whole of it, 48 tall or more",
  },
  {
    file: "start-later.web.tsx",
    marker: "className={className}",
    why: "a quiet way on: 44 tall by its look",
  },
  {
    file: "thread-row.web.tsx",
    marker: "PRESS_CLASS",
    why: "a thread in the channel list, edge to edge with the next: a 44 box would take the neighbour's press",
  },
];

/** The opening tags of the controls in one file's source. */
function controls(source: string): string[] {
  const found: string[] = [];
  const opening =
    /<(button|a|input|Radix\w+\.(?:Trigger|Item|Close|CheckboxItem|RadioItem))\b/g;
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    // The tag runs to the first `>` outside braces and quotes.
    let depth = 0;
    let quote: string | null = null;
    let end = match.index + match[0].length;
    for (; end < source.length; end++) {
      const char = source[end]!;
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'" || char === "`") quote = char;
      else if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0 && source[end - 1] !== "=") break;
    }
    const tag = source.slice(match.index, end + 1);
    if (match[1] === "input" && !/type=("|\{.*")(checkbox|radio)"/.test(tag))
      continue;
    if (/\basChild\b/.test(tag)) continue;
    found.push(tag);
  }
  return found;
}

/** What a component takes from a function of its file: `const { a } = use()`. */
const TAKEN = /\n +const (?:\{([^}]*)\}|(\w+)) = (\w+)\(/g;

/** Names this file defines whose definition carries the reach. */
function reachNames(source: string): string[] {
  const names = ["REACH_CLASS"];
  // A definition runs from its name to the next one or a blank line.
  const definition =
    /(?:^|\n)(?:export )?(?:const|function) (\w+)\b([\s\S]*?)(?=\n\n|\n(?:export )?const |$)/g;
  let grew = true;
  while (grew) {
    grew = false;
    for (
      let match = definition.exec(source);
      match;
      match = definition.exec(source)
    ) {
      const [, name, body] = match;
      if (names.includes(name!)) continue;
      if (names.some((known) => new RegExp(`\\b${known}\\b`).test(body!))) {
        names.push(name!);
        grew = true;
      }
    }
    definition.lastIndex = 0;
  }
  for (const [, parts, name, from] of source.matchAll(TAKEN)) {
    if (!names.includes(from!)) continue;
    const taken = name ? [name] : parts!.split(",").map((part) => part.trim());
    // Only what is worn: the rest of what it hands back is no class.
    names.push(...taken.filter((part) => /class/i.test(part)));
  }
  return names;
}

const paths = [
  ...readdirSync(UI)
    .filter((name) => name.endsWith(".tsx") && !name.endsWith(".spec.tsx"))
    .map((name) => join(UI, name)),
  ...readdirSync(SHARED, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".web.tsx"))
    .map((name) => join(SHARED, name)),
];
const read = (file: string) =>
  readFileSync(
    paths.find((path) => basename(path) === file)!,
    "utf8",
  );

describe("every control in the new web tree answers a finger across 44 (#6940)", () => {
  it("each control takes the reach, is big enough, or is listed with its reason", () => {
    const loose: string[] = [];
    for (const file of paths.map((path) => basename(path))) {
      const source = read(file);
      const names = reachNames(source);
      for (const tag of controls(source)) {
        const reaches = names.some((name) =>
          new RegExp(`\\b${name}\\b`).test(tag),
        );
        if (reaches || BIG_ENOUGH.test(tag)) continue;
        const listed = WITHOUT_REACH.some(
          (entry) => entry.file === file && tag.includes(entry.marker),
        );
        if (!listed) loose.push(`${file}: ${tag.split("\n")[0]}`);
      }
    }
    expect(loose).toEqual([]);
  });

  it("every listed exception still names a control that is there", () => {
    const stale = WITHOUT_REACH.filter(
      ({ file, marker }) =>
        !controls(read(file)).some((tag) => tag.includes(marker)),
    );
    expect(stale).toEqual([]);
  });

  it("finds the controls it is meant to: Button, the switch, the checkbox and the radio", () => {
    expect(controls(read("button.web.tsx"))).toHaveLength(2);
    expect(controls(read("icon-button.web.tsx"))).toHaveLength(2);
    expect(controls(read("switch.web.tsx"))).toHaveLength(1);
    // The checkbox and the radio are one input (#8315).
    expect(controls(read("checkbox.web.tsx"))).toHaveLength(1);
  });
});
