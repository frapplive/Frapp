import { useLocalSearchParams } from "expo-router";
import {
  CHECK_IN_LINK_TOKEN_PARAM,
  COUNCIL_CHECK_IN_PARAM,
  councilCheckInTarget,
} from "@repo/validation";
import { COUNCIL_CHECK_IN_WORDS } from "@repo/hooks/council-check-in";
import { CouncilCheckInScreen } from "@/frapp/council/check-in-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";

/** What a council event's code opens in the app (#8909): `flip-map.ts` sends the link here. */
export default function NewFrappCouncilCheckIn() {
  const params = useLocalSearchParams<{
    [COUNCIL_CHECK_IN_PARAM]?: string | string[];
    [CHECK_IN_LINK_TOKEN_PARAM]?: string | string[];
  }>();
  const target = councilCheckInTarget(
    params[COUNCIL_CHECK_IN_PARAM],
    params[CHECK_IN_LINK_TOKEN_PARAM],
  );
  if (!target) return <GoneScreen line={COUNCIL_CHECK_IN_WORDS.gone} />;
  // The next code scanned is a new scan, on the same screen.
  return <CouncilCheckInScreen key={target.token} {...target} />;
}
