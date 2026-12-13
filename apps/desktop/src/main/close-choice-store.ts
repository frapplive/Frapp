import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import {
  type CloseChoice,
  type CloseSettings,
  parseCloseSettings,
  serializeCloseSettings,
} from "../shared/close-choice";

const choiceFile = (): string => path.join(app.getPath("userData"), "close-choice.json");

/** The saved close settings; before the member answered, no choice and the tray. */
export function loadCloseSettings(): CloseSettings {
  try {
    return parseCloseSettings(fs.readFileSync(choiceFile(), "utf8"));
  } catch {
    return parseCloseSettings(null);
  }
}

/** The member's answer to the first-close question, or null before they gave one. */
export function loadCloseChoice(): CloseChoice | null {
  return loadCloseSettings().choice;
}

/** Whether a kept-running window stays on the Windows taskbar (`awayMode`). */
export function loadKeepOnTaskbar(): boolean {
  return loadCloseSettings().keepOnTaskbar;
}

/** Writes one setting and keeps the other as saved. */
function saveCloseSettings(change: Partial<CloseSettings>): void {
  try {
    const next = { ...loadCloseSettings(), ...change };
    fs.mkdirSync(path.dirname(choiceFile()), { recursive: true });
    fs.writeFileSync(choiceFile(), serializeCloseSettings(next));
  } catch {
    // Not saved: the next close asks again, or keeps the earlier switch, which is harmless.
  }
}

export function saveCloseChoice(choice: CloseChoice): void {
  saveCloseSettings({ choice });
}

export function saveKeepOnTaskbar(keepOnTaskbar: boolean): void {
  saveCloseSettings({ keepOnTaskbar });
}
