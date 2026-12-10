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
}
