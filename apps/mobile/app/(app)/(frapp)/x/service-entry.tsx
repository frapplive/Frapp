import { useLocalSearchParams } from "expo-router";
import { ServiceEntryScreen } from "@/frapp/profile/service-entry-screen";
import { ENTRY_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One of your service entries (3D6, #7438): `/x/service-entry?entry=<id>`, pushed over Profile's Hours. */
export default function NewFrappServiceEntry() {
  const params = useLocalSearchParams<{
    [ENTRY_PARAM]?: string | string[];
  }>();
  const entryId = firstParam(params[ENTRY_PARAM]) ?? "";
  return <ServiceEntryScreen key={entryId} entryId={entryId} />;
}
