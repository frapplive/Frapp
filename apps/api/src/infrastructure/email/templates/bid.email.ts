import type { SendBidEmailParams } from '#domain/adapters/email.interface';
import { BID_WORDS, bidEmailFooter } from '@repo/validation';
import type { HouseCounts } from '@repo/validation/house';
import {
  clipName,
  emailFooter,
  type EmailContent,
} from '../layout/email-layout';

/** The `cid:` the bid email's picture of the house is attached under. */
export const BID_HOUSE_CONTENT_ID = 'house';

/**
 * The tallest the picture sits, in CSS pixels: about the board's frame
 * (`N-BidStates`), so the house doesn't push "Open your bid"
 * off a phone's first screen.
 */
export const BID_PICTURE_MAX_HEIGHT = 360;

/** The picture of the house as drawn for this email, or null for none. */
export type BidEmailPicture = {
  /** Its size in the email, in CSS pixels (the PNG is twice this). */
  width: number;
  height: number;
  /** Who is home in it, for its words. */
  counts: HouseCounts;
};

/**
 * A bid's link to the prospect (#6561; `N-BidStates`, "The bid email"):
 * "Northfield is offering you a bid", the picture of the house with your
 * window waiting beside the door (#6566), the line in Paul's words, one
 * button, when it's open until and who sent it, and Paul's footer. Nothing
 * asks for a reply, and it carries no reply-to: a prospect texts the
 * member who gave the bid (Paul, 2026-12-14).
 */
export function bidEmail(
  params: SendBidEmailParams,
  picture: BidEmailPicture | null,
): EmailContent {
  const named = clipName(params.chapterName);
  const chapter = named ?? 'A chapter';
  const className = clipName(params.className);
  const until = BID_WORDS.openUntil(
    params.expiresAt,
    clipName(params.extenderFirstName),
  );
  return {
    subject: BID_WORDS.emailSubject(chapter),
    heading: named ?? 'Your bid',
    blocks: [
      ...(picture
        ? [
            {
              kind: 'image' as const,
              contentId: BID_HOUSE_CONTENT_ID,
              width: picture.width,
              height: picture.height,
              alt: BID_WORDS.emailHouseAlt(chapter, picture.counts, className),
            },
          ]
        : []),
      {
        kind: 'line',
        text: BID_WORDS.emailLine(clipName(params.firstName), named, className),
      },
      { kind: 'button', label: BID_WORDS.openBid, url: params.bidUrl },
      ...(until ? [{ kind: 'note' as const, text: until }] : []),
      { kind: 'note', text: bidEmailFooter(named ?? 'the chapter') },
    ],
    footer: emailFooter(named),
  };
}
