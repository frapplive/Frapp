import { useLocalSearchParams } from "expo-router";
import { SettingsPageScreen } from "@/frapp/settings/settings-page-screen";

/**
 * One page of Settings or Chapter settings (3F, #6456): `?page=<id>`, and
 * `&straight=1` where it opened in its list's place (a chair's one area).
 */
export default function NewFrappSettingsPage() {
  const { page, straight } = useLocalSearchParams<{
    page?: string;
    straight?: string;
  }>();
  return (
    <SettingsPageScreen
      id={typeof page === "string" ? page : undefined}
      straight={straight === "1"}
    />
  );
}
