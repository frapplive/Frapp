import { RUNNING_VERSION } from "@/frapp/new-version/version";

/** Which build this is, for an open app to ask whether a newer one is out. */
export const dynamic = "force-static";

export function GET(): Response {
  return Response.json({ version: RUNNING_VERSION });
}
