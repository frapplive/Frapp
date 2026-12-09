import { useLocalSearchParams } from "expo-router";
import { DIRECTORY_WORDS } from "@repo/hooks";
import { MemberScreen } from "@/frapp/directory/member-screen";
import { MEMBER_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/** A member's page (3D3, #7435): `/x/member?member=<userId>`, pushed over what opened it. */
export default function NewFrappMember() {
  const params = useLocalSearchParams<{
    [MEMBER_PARAM]?: string | string[];
  }>();
  const userId = firstParam(params[MEMBER_PARAM]);
  if (!userId) return <EmptyLine line={DIRECTORY_WORDS.memberGone} />;
  return <MemberScreen key={userId} userId={userId} />;
}
