import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { CronExpression } from '@nestjs/schedule';
import { ReportedCron } from './reported-cron.decorator';
import {
  CHAT_LINK_PREVIEW_REPOSITORY,
  MAX_LINK_PREVIEW_ATTEMPTS,
  type IChatLinkPreviewRepository,
  type LinkPreviewCandidate,
} from '#domain/repositories/chat-link-preview.repository.interface';
import {
  LINK_PREVIEW_FETCHER,
  type ILinkPreviewFetcher,
} from '#domain/adapters/link-preview.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  videoEmbedFromUrl,
  videoEmbedProviderName,
  videoEmbedThumbnailUrl,
  type VideoEmbed,
} from '@repo/validation';
import type { ChatLinkPreview } from '#domain/entities/chat.entity';
import {
  LINK_PREVIEW_BUCKET,
  linkPreviewImagePath,
} from '#domain/constants/storage';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { logThrowable } from '../../infrastructure/observability/log-throwable';

/**
 * Pages read per tick, across every chapter, newest first. Each read is
 * capped at 5 seconds and its image at another 5, so a tick of slow pages
 * still ends well inside a minute; ticks on one replica never overlap.
 */
export const LINK_PREVIEW_BATCH = 5;
/**
 * Waiting rows looked at per tick, so the batch can be shared out across
 * chapters: one chapter's burst of links (or of slow pages) takes one place
 * in a tick, not all five, and every other chapter's links still move.
 */
export const LINK_PREVIEW_CANDIDATES = 50;
/** Gone rows whose image is deleted per read of them. */
export const LINK_PREVIEW_GONE_BATCH = 20;
/**
 * Passes one run may make: a pass that left links waiting, or that a wake
 * landed in, is followed by another, up to this many, and a gone-row read
 * that came back full is followed by another, up to this many. Six is what
 * the old five-second tick made in the 30 seconds between two of today's
 * ticks, so a backlog drains no slower than it did (#6061 step 5).
 */
export const LINK_PREVIEW_MAX_PASSES = 6;
/**
 * How long a read that broke on the way waits before the next try. Short,
 * because a preview is wanted while the conversation is still on screen.
 */
const LINK_PREVIEW_RETRY_AFTER_MS = 2 * 60 * 1000;
/** A link not read within a day is left as the plain link. */
const LINK_PREVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Reads each posted link's page in the background and stores its preview
 * card on the message (#4806, `spec/behavior/chat/README.md` § Link previews
 * and embeds). The message's Realtime UPDATE echo carries the card to every
 * open chat; until then, and whenever there is no card, the link shows plain.
 *
 * On each send or edit with a link (`wake`), and every 30 seconds as a
 * fallback: claim each waiting row with a compare-and-set on its
 * attempt count (so of several API replicas only one reads it), read the
 * page through the guarded fetcher, copy its image into the private `chat`
 * bucket, and store the card only while the message still links that URL.
 * A read that broke on the way is tried again two minutes later, three
 * tries at most, then given up as the plain link. Then delete the images of
 * rows whose message, link or preview went.
 */
@Injectable()
export class LinkPreviewSweepService {
  private readonly logger = new Logger(LinkPreviewSweepService.name);
  private running = false;
  /** A wake came while a sweep was running: sweep once more when it ends. */
  private sweepAgain = false;
  /** A tick asked for the gone rows' reap, which the running sweep owes. */
  private reapWanted = false;

  constructor(
    @Inject(CHAT_LINK_PREVIEW_REPOSITORY)
    private readonly previews: IChatLinkPreviewRepository,
    @Inject(LINK_PREVIEW_FETCHER)
    private readonly fetcher: ILinkPreviewFetcher,
    @Inject(STORAGE_PROVIDER)
    private readonly storage: IStorageProvider,
  ) {}

  /**
   * The fallback tick. A send or edit through the API wakes the sweep at
   * once (`wake`), and the API runs one instance, so this tick is for what
   * no wake reaches: a link the server posted itself, a read tried again
   * after a break, and the images of gone rows. Every 30 seconds rather than
   * every 5: each tick is two database reads even when nothing waits, and
   * at 5 seconds that was 24 calls a minute, the most of any scheduled job
   * (#6061 step 5).
   */
  @ReportedCron(CronExpression.EVERY_30_SECONDS)
  async handleLinkPreviewSweep(): Promise<void> {
    await this.runSweep(true);
  }

  /**
   * Reads a just-sent or just-edited message's link now instead of at the
   * next tick. Takes the message's text and does nothing when it holds no
   * `://` at all, so a plain message costs no read; a text that only looks
   * like a link costs one read that finds nothing. Never throws: a failed
   * wake leaves the row for the tick.
   */
  wake(text: string | null | undefined): void {
    if (!text?.includes('://')) return;
    this.runSweep(false).catch((error: unknown) => {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'link-preview-wake',
        message: 'link preview wake failed; the next tick reads it',
        error,
      });
    });
  }

  /**
   * One sweep at a time per process. A wake that lands while one is running
   * asks it to look once more when it ends, since its read may have been
   * made before the new row was queued; a tick that lands then hands it the
   * reap, so a busy stretch of wakes never skips the gone rows. A pass that
   * left links waiting goes again too, so a burst of more than one batch
   * doesn't wait for the tick.
   */
  private async runSweep(reap: boolean): Promise<void> {
    if (reap) this.reapWanted = true;
    if (this.running) {
      this.sweepAgain = true;
      return;
    }
    this.running = true;
    try {
      for (let pass = 0; pass < LINK_PREVIEW_MAX_PASSES; pass++) {
        this.sweepAgain = false;
        const { more } = await this.sweep(Date.now());
        if (this.reapWanted) {
          this.reapWanted = false;
          await this.reapGone();
        }
        if (!more && !this.sweepAgain) break;
      }
    } finally {
      this.running = false;
    }
  }

  /**
   * One pass's reads. Returns how many it read, carded and found failing, and
   * whether links were left waiting past this pass's batch.
   */
  async sweep(
    now: number,
  ): Promise<{ read: number; carded: number; failed: number; more: boolean }> {
    const pending = await this.previews.findPending({
      since: new Date(now - LINK_PREVIEW_WINDOW_MS).toISOString(),
      retryBefore: new Date(now - LINK_PREVIEW_RETRY_AFTER_MS).toISOString(),
      limit: LINK_PREVIEW_CANDIDATES,
    });
    const tally = { read: 0, carded: 0, failed: 0 };
    const reasons = new Set<string>();
    for (const row of fairShare(pending, LINK_PREVIEW_BATCH)) {
      if (!(await this.previews.claim(row))) continue;
      const claimed = { ...row, attempts: row.attempts + 1 };
      // A short link's video is the one an earlier read of it reached
      // (#7098); the allowlist gates the stored address again.
      const embed =
        videoEmbedFromUrl(row.url) ??
        (row.video_url ? videoEmbedFromUrl(row.video_url) : null);
      // Its last try was claimed and never finished (the write failed, or
      // the process died mid-read): it is the plain link (or the bare video
      // card) now, not a fourth read.
      if (row.attempts >= MAX_LINK_PREVIEW_ATTEMPTS) {
        await this.storeWithoutPage(claimed, embed);
        continue;
      }
      tally.read += 1;
      const result = await this.fetcher.fetchPreview(row.url);
      // A short link (`vm.tiktok.com/…`) is a video only once a redirect
      // takes it to one (#6474); the allowlist is the same gate either way.
      // The address is noted on the row first, so a try whose write then
      // fails still ends as the video (#7098).
      const reached = embed ? null : firstVideo(result.addresses);
      if (reached) await this.noteVideo(claimed, reached.address);
      const video = embed ?? reached?.video ?? null;
      if (result.outcome === 'failed') {
        tally.failed += 1;
        reasons.add(result.reason);
        // Out of tries: the plain link (or the bare video card), for good.
        if (
          claimed.attempts >= MAX_LINK_PREVIEW_ATTEMPTS &&
          (await this.storeWithoutPage(claimed, video))
        ) {
          tally.carded += 1;
        }
        continue;
      }
      if (result.outcome === 'none') {
        if (await this.storeWithoutPage(claimed, video)) tally.carded += 1;
        continue;
      }
      const { preview } = result;
      const imagePath = await this.copyFirstImage(claimed, [
        preview.image_url,
        video && videoEmbedThumbnailUrl(video),
      ]);
      const card: ChatLinkPreview = {
        url: row.url,
        title: preview.title,
        site_name: preview.site_name,
        description: preview.description,
        has_image: imagePath !== null,
        ...(video ? { embed: video } : {}),
      };
      if (await this.store(claimed, card, imagePath)) tally.carded += 1;
    }
    if (tally.failed > 0) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'link-preview-sweep-read',
        message: `link preview reads failed for ${tally.failed} of ${tally.read} link(s); each is tried again shortly`,
        tags: { reason: [...reasons].sort().join(',') },
      });
    }
    return { ...tally, more: pending.length > LINK_PREVIEW_BATCH };
  }

  /**
   * Ends a read that brought no page: the plain link, or for a video link
   * the bare video card (#6410), which still plays on a tap. Instagram
   * answers most server reads with a sign-in page, so its reels end here.
   * True when a card was stored.
   */
  private async storeWithoutPage(
    row: LinkPreviewCandidate,
    embed: VideoEmbed | null,
  ): Promise<boolean> {
    if (!embed) {
      await this.store(row, null, null);
      return false;
    }
    const imagePath = await this.copyFirstImage(row, [
      videoEmbedThumbnailUrl(embed),
    ]);
    return this.store(
      row,
      {
        url: row.url,
        title: null,
        site_name: videoEmbedProviderName(embed.provider),
        description: null,
        has_image: imagePath !== null,
        embed,
      },
      imagePath,
    );
  }

  /**
   * Stores the answer, deleting the image this read copied when the row
   * moved on, and the one an earlier read stored when this replaced it.
   * True when a card was stored.
   */
  private async store(
    row: LinkPreviewCandidate,
    card: ChatLinkPreview | null,
    imagePath: string | null,
  ): Promise<boolean> {
    let finish;
    try {
      finish = await this.previews.finish(row, card, imagePath);
    } catch (error) {
      // The row stays claimed with a try spent, so it is read again after
      // the wait; one whose last try this was is ended by the tick after the
      // wait as the plain link, or as the video its read reached (#7098).
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'link-preview-sweep-write',
        message: 'link preview write failed',
        error,
      });
      if (imagePath) await this.deleteImages([imagePath]);
      return false;
    }
    const orphans = [
      ...(finish.stored ? [] : [imagePath]),
      finish.replacedImagePath,
    ].filter((path): path is string => !!path);
    if (orphans.length > 0) await this.deleteImages(orphans);
    return finish.stored && card !== null;
  }

  /**
   * Notes the video a read reached on its row. A failed note costs only the
   * card in the rare case the row's last try then never finishes.
   */
  private async noteVideo(
    row: LinkPreviewCandidate,
    videoUrl: string,
  ): Promise<void> {
    try {
      await this.previews.noteVideo(row, videoUrl);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'link preview video note failed',
        error,
      );
    }
  }

  /** Copies the first of these images that reads into storage. */
  private async copyFirstImage(
    row: LinkPreviewCandidate,
    imageUrls: readonly (string | null)[],
  ): Promise<string | null> {
    for (const url of imageUrls) {
      if (!url) continue;
      const path = await this.copyImage(row, url);
      if (path) return path;
    }
    return null;
  }

  /** Copies the page's image into storage; its key, or null without one. */
  private async copyImage(
    row: LinkPreviewCandidate,
    imageUrl: string,
  ): Promise<string | null> {
    const image = await this.fetcher.fetchImage(imageUrl);
    if (image.outcome !== 'image') return null;
    const path = linkPreviewImagePath(
      row.chapter_id,
      row.channel_id,
      row.message_id,
      randomUUID(),
    );
    try {
      await this.storage.uploadFile(
        LINK_PREVIEW_BUCKET,
        path,
        image.bytes,
        image.contentType,
      );
      return path;
    } catch (error) {
      // The card goes out without its image rather than not at all.
      logThrowable(
        this.logger,
        'warn',
        'link preview image upload failed',
        error,
      );
      return null;
    }
  }

  /**
   * Deletes the images of gone rows, then the rows: a batch at a time, and
   * another while each comes back full and wholly reaped, up to
   * {@link LINK_PREVIEW_MAX_PASSES}, so a channel's worth of gone rows clears
   * as fast as it did on the five-second tick.
   */
  async reapGone(): Promise<number> {
    let reaped = 0;
    for (let pass = 0; pass < LINK_PREVIEW_MAX_PASSES; pass++) {
      const gone = await this.previews.findGone(LINK_PREVIEW_GONE_BATCH);
      let reapedNow = 0;
      for (const row of gone) {
        if (row.image_path && !(await this.deleteImages([row.image_path]))) {
          // Kept, so the next tick tries the delete again.
          continue;
        }
        await this.previews.deleteGone(row.chapter_id, row.message_id);
        reapedNow += 1;
      }
      reaped += reapedNow;
      // A short batch is the last; one with a kept row would read it again.
      if (gone.length < LINK_PREVIEW_GONE_BATCH || reapedNow < gone.length) {
        break;
      }
    }
    return reaped;
  }

  private async deleteImages(paths: string[]): Promise<boolean> {
    try {
      await this.storage.deleteFiles(LINK_PREVIEW_BUCKET, paths);
      return true;
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        'link preview image delete failed',
        error,
      );
      return false;
    }
  }
}

/** The first of these addresses that is a video, or null (#6474). */
function firstVideo(
  addresses: readonly string[],
): { address: string; video: VideoEmbed } | null {
  for (const address of addresses) {
    const video = videoEmbedFromUrl(address);
    if (video) return { address, video };
  }
  return null;
}

/**
 * Up to `limit` rows, newest first within each chapter, taking one row from
 * each chapter in turn (the chapter with the newest row first), so no chapter
 * fills a tick while another's links wait.
 */
export function fairShare(
  rows: readonly LinkPreviewCandidate[],
  limit: number,
): LinkPreviewCandidate[] {
  const byChapter = new Map<string, LinkPreviewCandidate[]>();
  for (const row of rows) {
    byChapter.set(row.chapter_id, [
      ...(byChapter.get(row.chapter_id) ?? []),
      row,
    ]);
  }
  const queues = [...byChapter.values()];
  const picked: LinkPreviewCandidate[] = [];
  for (let round = 0; picked.length < limit; round += 1) {
    const before = picked.length;
    for (const queue of queues) {
      if (picked.length >= limit) break;
      const row = queue[round];
      if (row) picked.push(row);
    }
    if (picked.length === before) break;
  }
  return picked;
}
