import { useLocalSearchParams } from "expo-router";
import { isNameOnlyVisit, NAME_ONLY_PARAM } from "@repo/hooks";
import { WelcomeFlow } from "@/frapp/start/invite/welcome-flow";

/**
 * `/welcome`: a member's name, where it was never given, and notifications;
 * with `?only=name`, the name alone (#8209).
 */
export default function NewFrappWelcome() {
  const params = useLocalSearchParams();
  return <WelcomeFlow nameOnly={isNameOnlyVisit(params[NAME_ONLY_PARAM])} />;
}
