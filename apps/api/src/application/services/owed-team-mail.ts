import type { Logger } from '@nestjs/common';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';
import { EMAIL_SEND_CONCURRENCY } from './email-send-pool';

/** How many a sweep takes at once. */
const SWEEP_BATCH = 20;
/** Every claim's last try (its SQL function): nobody hears of it after. */
const LAST_TRY = 6;

interface Claimed {
  id: string;
  attempts: number;
}

/** One kind of email owed to Frapp's team. */
export interface OwedTeamMail<Mail extends Claimed> {
  logger: Logger;
  /** Names it in a reported failure: `suggestion`. */
  site: string;
  /** What is due, or the first try of the one named. */
  claim(limit: number, id?: string): Promise<Mail[]>;
  /** False when it didn't go, which leaves it owed. */
  send(mail: Mail): Promise<boolean>;
  markSent(mail: Mail): Promise<void>;
  /** Each try, sent or not. */
  record(
    mail: Mail,
    properties: { sent: boolean; attempt: number },
  ): Promise<void>;
  /** What a reported failure is filed under, so its kinds stay apart. */
  tags?(mail: Mail): Record<string, string>;
}

/**
 * The first try, for the row just written. Never throws: the row is what owes
 * the email, so the sweep sends one that didn't go. False when nothing
 * was tried, so {@link OwedTeamMail.record} heard nothing either.
 */
export async function sendNewTeamMail<Mail extends Claimed>(
  owed: OwedTeamMail<Mail>,
  id: string,
): Promise<boolean> {
  try {
    await sendClaimed(owed, await owed.claim(1, id));
    return true;
  } catch (error) {
    reportCaughtFailure(owed.logger, {
      level: 'warning',
      site: `${owed.site}-send`,
      message: `Could not email the team about ${id}; the sweep will`,
      error,
    });
    return false;
  }
}

/** The sweep: every email that is due. */
export async function sendDueTeamMail<Mail extends Claimed>(
  owed: OwedTeamMail<Mail>,
): Promise<{ sent: number; failed: number }> {
  const went = await sendClaimed(owed, await owed.claim(SWEEP_BATCH));
  const sent = went.filter(Boolean).length;
  return { sent, failed: went.length - sent };
}

function sendClaimed<Mail extends Claimed>(
  owed: OwedTeamMail<Mail>,
  claimed: Mail[],
): Promise<boolean[]> {
  return mapWithConcurrency(claimed, EMAIL_SEND_CONCURRENCY, async (mail) => {
    let failure: unknown;
    const sent = await owed
      .send(mail)
      .then(async (went) => {
        if (went) await owed.markSent(mail);
        return went;
      })
      .catch((error: unknown) => {
        failure = error;
        return false;
      });
    if (failure || (!sent && mail.attempts >= LAST_TRY)) {
      reportCaughtFailure(owed.logger, {
        level: 'warning',
        site: `${owed.site}-email`,
        message: `The team's ${owed.site} email about ${mail.id} failed ${mail.attempts} times`,
        error: failure,
        tags: owed.tags?.(mail),
      });
    }
    await owed.record(mail, { sent, attempt: mail.attempts });
    return sent;
  });
}
