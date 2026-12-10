import { useLocalSearchParams } from "expo-router";
import { SettingsPageScreen } from "@/frapp/settings/settings-page-screen";

/**
 * One page of Settings or Chapter settings (3F, #6456): `?page=<id>`,
 * `&straight=1` where it opened in its list's place (a chair's one area),
 * `&view=` for a list the page opens as its own screen (3F2, #7444), and
 * on a feature page `&tab=` and `&can=<permission>` for one Who can (3F7).
 */
export default function NewFrappSettingsPage() {
  const { page, straight, view, tab, can } = useLocalSearchParams<{
    page?: string;
    straight?: string;
    view?: string;
    tab?: string;
    can?: string;
  }>();
  return (
    <SettingsPageScreen
      id={typeof page === "string" ? page : undefined}
      straight={straight === "1"}
      view={typeof view === "string" ? view : undefined}
      tab={typeof tab === "string" ? tab : undefined}
      can={typeof can === "string" ? can : undefined}
    />
  );
}
