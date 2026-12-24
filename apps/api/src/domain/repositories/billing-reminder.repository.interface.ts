import type { BillingReminder } from '../utils/billing-reminders';

export const BILLING_REMINDER_REPOSITORY = 'BILLING_REMINDER_REPOSITORY';

type ReminderKey = Pick<BillingReminder, 'kind' | 'due_on'>;

export interface IBillingReminderRepository {
  /** True for the one caller that gets to send it; false once it is taken. */
  claim(chapterId: string, reminder: ReminderKey): Promise<boolean>;
  /** Gives a claimed one back, so the next sweep tries again. */
  release(chapterId: string, reminder: ReminderKey): Promise<void>;
}
