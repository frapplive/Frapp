import {
  MEMBER_STATUS_TONE,
  type MemberStatus,
} from "@repo/hooks/member-status";
import { color } from "@repo/theme/phone";

const TONE = {
  ok: color.ok,
  warn: color.warn,
  bad: color.bad,
  faint: color.textFaint,
} as const;

/** The color a status is drawn in: its dot and its picture. */
export const statusColor = (status: MemberStatus | null) =>
  TONE[status ? MEMBER_STATUS_TONE[status] : "faint"];
