import { useLocalSearchParams } from "expo-router";
import { MemberScreen } from "@/frapp/directory/member-screen";
import { MEMBER_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** A member's page (#9146): `/member?member=<userId>`, pushed over what named them. */
export default function NewFrappMember() {
  const params = useLocalSearchParams<{
    [MEMBER_PARAM]?: string | string[];
  }>();
  const userId = firstParam(params[MEMBER_PARAM]) ?? "";
  return <MemberScreen key={userId} userId={userId} />;
}
