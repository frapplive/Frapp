import { useLocalSearchParams } from "expo-router";
import { SettingsPageScreen } from "@/frapp/settings/settings-page-screen";

/**
 * One page of Settings or Chapter settings (3F, #6456): `?page=<id>`,
 * `&straight=1` where it opened in its list's place (a chair's one area),
 * `&view=` for a list the page opens as its own screen (3F2, #7444), and
 * `&item=` for the tier, role or group that screen opens (3F5, #7447), with
 * `&semester=` for the past one a person's study hours are shown in (#8758),
 * and on a feature page `&tab=` and `&can=<permission>` for one of its Permissions (3F7).
 * `&setting=` is the row the page opens scrolled to (#8526).
 */
export default function NewFrappSettingsPage() {
  const { page, straight, view, item, semester, tab, can, setting } =
    useLocalSearchParams<{
      page?: string;
      straight?: string;
      view?: string;
      item?: string;
      semester?: string;
      tab?: string;
      can?: string;
      setting?: string;
    }>();
  return (
    <SettingsPageScreen
      id={typeof page === "string" ? page : undefined}
      straight={straight === "1"}
      view={typeof view === "string" ? view : undefined}
      item={typeof item === "string" ? item : undefined}
      semester={typeof semester === "string" ? semester : undefined}
      tab={typeof tab === "string" ? tab : undefined}
      can={typeof can === "string" ? can : undefined}
      setting={typeof setting === "string" ? setting : undefined}
    />
  );
}
