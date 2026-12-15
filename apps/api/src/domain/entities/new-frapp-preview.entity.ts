/**
 * One account's new Frapp preview switch (`new_frapp_preview`, #6443). Since
 * 2026-12-10 every signed-in account may preview; the row is added the first
 * time the account presses the switch, and `switched_on` is the switch. No row
 * reads as off. Dropped at the cutover sweep (#6440).
 */
export interface NewFrappPreview {
  user_id: string;
  switched_on: boolean;
  added_at: string;
  switched_at: string | null;
  /** When the account closed the new Frapp's first-time notice (#6484), or null. */
  notice_seen_at: string | null;
  /**
   * The account's pick of look since the new look became the default
   * (#8023): null when it hasn't picked, which reads as the new look.
   */
  new_look: boolean | null;
  new_look_at: string | null;
  /** When the account closed the one-time "new look" notice (#8023), or null. */
  announcement_seen_at: string | null;
}
