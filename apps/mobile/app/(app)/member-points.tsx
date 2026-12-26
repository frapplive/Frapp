import { useLocalSearchParams } from "expo-router";
import { MemberPointsScreen } from "@/frapp/directory/member-points-screen";
import { MEMBER_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** A member's points this semester (#9146): `/member-points?member=<userId>`, pushed over their page. */
export default function NewFrappMemberPoints() {
  const params = useLocalSearchParams<{
    [MEMBER_PARAM]?: string | string[];
  }>();
  const userId = firstParam(params[MEMBER_PARAM]) ?? "";
  return <MemberPointsScreen key={userId} userId={userId} />;
}
