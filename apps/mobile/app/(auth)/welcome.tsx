import { useLocalSearchParams } from "expo-router";
import { isNameOnlyVisit, NAME_ONLY_PARAM } from "@repo/hooks";
import { WelcomeFlow } from "@/frapp/onboarding/join/welcome-flow";

/**
 * `/welcome`: Your room, Notifications, then the front door once; with
 * `?only=name`, Your room alone (#8209).
 */
export default function NewFrappWelcome() {
  const params = useLocalSearchParams();
  return <WelcomeFlow nameOnly={isNameOnlyVisit(params[NAME_ONLY_PARAM])} />;
}
