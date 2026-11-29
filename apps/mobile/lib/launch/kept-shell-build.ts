import * as Updates from "expo-updates";
import { readClientVersion } from "@/lib/client-version";

/**
 * The build a kept shell row was written by (`kept-shell.ts`): the native
 * version and build, and the over-the-air update this launch is running. A
 * row from any other is dropped unread, so a store build or an update that
 * changes an answer's shape never draws an old one (#6061 step 4). Expo Go and
 * a development build name no native build and run no update, so they share
 * `dev` and keep their own rows.
 */
export function keptShellBuild(): string {
  let update: string | null = null;
  try {
    update = Updates.updateId ?? null;
  } catch {
    update = null;
  }
  return `${readClientVersion() ?? "dev"}|${update ?? "embedded"}`;
}
