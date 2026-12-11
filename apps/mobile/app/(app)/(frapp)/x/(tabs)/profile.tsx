import { useLocalSearchParams, useRouter } from "expo-router";
import { profileOpening } from "@repo/hooks/profile-records";
import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { ProfileScreen } from "@/frapp/profile/profile-screen";
import { firstParam } from "@/lib/route-params";

const OPEN = WEB_ADDRESS_PARAMS.profile.open;
const NEW = ONE_SHOT_ADDRESS_PARAMS.new;

/**
 * Profile: your page (3D5, #7437), with the shell's menu and Settings.
 * `?open=points|service|study` opens that tab, and `&new=1` with `service`
 * New's Log hours (3D7, #7439), as web's `/profile?open=` does
 * (`profilePath`).
 */
export default function NewFrappProfile() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [OPEN]?: string | string[];
    [NEW]?: string | string[];
  }>();
  return (
    <ProfileScreen
      opening={profileOpening(
        firstParam(params[OPEN]),
        firstParam(params[NEW]),
      )}
      onDoor={(door) => router.setParams({ [OPEN]: door ?? undefined })}
      onLogOpened={() => router.setParams({ [NEW]: undefined })}
    />
  );
}
