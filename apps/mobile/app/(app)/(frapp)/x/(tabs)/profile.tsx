import { useLocalSearchParams, useRouter } from "expo-router";
import { profileAddressProps } from "@repo/hooks/use-profile-opening";
import { ProfileScreen } from "@/frapp/profile/profile-screen";
import { firstParam } from "@/lib/route-params";

/**
 * Profile: your page (3D5, #7437), with the shell's menu and Settings.
 * `?open=points|service|study` opens that tab, and `&new=1` with `service`
 * New's Log hours (3D7, #7439), as web's `/profile?open=` does
 * (`profilePath`; `profileAddressProps` reads and writes the route).
 */
export default function NewFrappProfile() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  return (
    <ProfileScreen
      {...profileAddressProps(
        (name) => firstParam(params[name]),
        (changes) =>
          router.setParams(
            Object.fromEntries(
              Object.entries(changes).map(([name, value]) => [
                name,
                value ?? undefined,
              ]),
            ),
          ),
      )}
    />
  );
}
