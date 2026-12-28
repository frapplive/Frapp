import type { AuditLineProps } from "./audit-line.model";

export const auditLineStates: Record<string, AuditLineProps> = {
  "a role changed": {
    says: "Jordan Hale changed the role Treasurer",
    detail: "name, color",
    asides: ["4:12 PM"],
  },
  "one with nothing more to say, pinned": {
    says: "Maya Kim removed a member",
    asides: ["Yesterday at 4:12 PM", "Pinned"],
  },
};
