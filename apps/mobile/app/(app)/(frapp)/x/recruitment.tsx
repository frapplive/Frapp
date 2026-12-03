import { SHELL_PLACE_NAMES } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** Recruitment, until its stage of the cutover builds it. */
export default function NewFrappRecruitment() {
  return <PlaceholderScreen title={SHELL_PLACE_NAMES.recruitment} />;
}
