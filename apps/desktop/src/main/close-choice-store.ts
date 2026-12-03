import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { type CloseChoice, parseCloseChoice, serializeCloseChoice } from "../shared/close-choice";

const choiceFile = (): string => path.join(app.getPath("userData"), "close-choice.json");

/** The member's answer to the first-close question, or null before they gave one. */
export function loadCloseChoice(): CloseChoice | null {
  try {
    return parseCloseChoice(fs.readFileSync(choiceFile(), "utf8"));
  } catch {
    return null;
  }
}

export function saveCloseChoice(choice: CloseChoice): void {
  try {
    fs.mkdirSync(path.dirname(choiceFile()), { recursive: true });
    fs.writeFileSync(choiceFile(), serializeCloseChoice(choice));
  } catch {
    // Not saved: the next close asks again, which is harmless.
  }
}
