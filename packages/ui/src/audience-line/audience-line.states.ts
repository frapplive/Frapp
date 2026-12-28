import type { AudienceLineProps } from "./audience-line.model";

const children = "Only people in officers will see these";
export const audienceLineStates: Record<string, AudienceLineProps> = {
  "from a locked channel": { children },
  "beside the channel's own lock": { lock: false, children },
};
