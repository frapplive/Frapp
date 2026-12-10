import { useLocalSearchParams } from "expo-router";
import { EditProfileScreen } from "@/frapp/profile/edit-profile-screen";
import { FOCUS_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** Edit profile (3D5, #7437): `/x/edit-profile?focus=<field>`, pushed over your Profile. */
export default function NewFrappEditProfile() {
  const params = useLocalSearchParams<{
    [FOCUS_PARAM]?: string | string[];
  }>();
  return <EditProfileScreen focus={firstParam(params[FOCUS_PARAM]) ?? null} />;
}
