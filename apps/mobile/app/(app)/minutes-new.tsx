import { NewMinutesScreen } from "@/frapp/minutes/new-minutes-screen";

/**
 * New minutes (#8191): `/minutes-new`, pushed from New's New minutes, as
 * web's New opens `/documents?type=minutes&new=minutes`.
 */
export default function NewFrappNewMinutes() {
  return <NewMinutesScreen />;
}
