import { useLocalSearchParams } from "expo-router";
import { SettingsPageScreen } from "@/frapp/settings/settings-page-screen";

/** One page of Settings or Chapter settings (3F, #6456): `?page=<id>`. */
export default function NewFrappSettingsPage() {
  const { page } = useLocalSearchParams<{ page?: string }>();
  return (
    <SettingsPageScreen id={typeof page === "string" ? page : undefined} />
  );
}
