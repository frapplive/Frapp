/**
 * One account on the new Frapp preview allowlist (`new_frapp_preview`, #6443).
 * A row is the allowlist entry; `switched_on` is that account's switch. No row
 * means the account can't see or set the switch. Dropped at the cutover sweep
 * (#6440).
 */
export interface NewFrappPreview {
  user_id: string;
  switched_on: boolean;
  added_at: string;
  switched_at: string | null;
}
