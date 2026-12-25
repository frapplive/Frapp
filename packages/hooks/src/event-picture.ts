import type { PictureName } from "@repo/theme/pictures";

/**
 * What each kind of event has drawn on its ticket, by the words in its name,
 * most telling first: a chapter's own type names are free text, so there is
 * no kind to look up. A name that says nothing gets the star.
 */
const BY_WORD: readonly (readonly [PictureName, RegExp])[] = [
  // A quiet day for somebody gets the plain star, whatever else it says.
  ["star", /\b(memorial(?! day)|funeral|vigil|remembrance|in memory)\b/i],
  ["frame", /\b(photos?|composites?|headshots?|portraits?)\b/i],
  [
    "compass",
    /\b(new members?|education|orientation|onboarding|retreats?|initiation|big.little|mentor\w*)\b/i,
  ],
  [
    "door",
    /\b(recruit\w*|rush|open house|bid day|info(rmation)? (night|session))\b/i,
  ],
  [
    "lamp",
    /\b(stud(y|ying)|scholarship|academics?|tutor\w*|homework|exams?|finals|midterms?|workshops?)\b/i,
  ],
  [
    "trophy",
    /\b(intramurals?|games?|tournaments?|championships?|matches|playoffs?|awards?|practice|(basket|foot|soft|volley|dodge|kick)ball|soccer)\b/i,
  ],
  [
    "sneaker",
    /\b(philanthrop\w*|service (hours?|days?|projects?|trips?|events?)|days? of service|volunteer\w*|community|clean.?ups?|fundrais\w*|charity|drives?|walks?|runs?|\d+k)\b|^service$/i,
  ],
  [
    "mugs",
    /\b(socials?|mixers?|part(y|ies)|formals?|dinners?|lunch(es)?|brunch(es)?|breakfasts?|barbecues?|bbqs?|tailgates?|coffee|networking|alumn\w*|parents?|family|\w+erhood|date (night|party)|birthdays?)\b/i,
  ],
  [
    "board",
    /\b(exec|executive|board|officers?|committees?|planning|budgets?)\b/i,
  ],
  [
    "gavel",
    /\b(meetings?|chapter|elections?|votes?|voting|hearings?|standards|ritual|ceremon(y|ies))\b/i,
  ],
];

const pictureIn = (
  words: string | null | undefined,
): PictureName | undefined =>
  words ? BY_WORD.find(([, word]) => word.test(words))?.[0] : undefined;

/**
 * The thing drawn on an event's ticket. Its own name says most, then its
 * type's; a council's event is the council's house.
 */
export function eventPicture(event: {
  name: string;
  typeName?: string | null;
  council?: boolean;
}): PictureName {
  if (event.council) return "columns";
  return pictureIn(event.name) ?? pictureIn(event.typeName) ?? "star";
}
