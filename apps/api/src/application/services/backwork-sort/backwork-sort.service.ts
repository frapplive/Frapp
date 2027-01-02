import { Injectable } from '@nestjs/common';
import { aiCatalogEntry } from '#domain/constants/ai-model-catalog';
import {
  BACKWORK_NAMES_PROMPT_VERSION,
  BackworkNamesOutputSchema,
  backworkNamesMessages,
  backworkNamesSystem,
  checkBackworkNames,
  type BackworkNamesFound,
  type BackworkNamesPage,
} from '#domain/utils/backwork-names';
import {
  BACKWORK_SORT_CHUNK,
  BACKWORK_SORT_PROMPT_VERSION,
  BackworkSortOutputSchema,
  backworkSortMessages,
  backworkSortSystem,
  checkBackworkSort,
  type BackworkSortFile,
  type BackworkSortedFile,
} from '#domain/utils/backwork-sort';
import { AiConsentService } from '../ai/ai-consent.service';
import { aiConsentRefusal } from '../ai/ai-consent-refusal';
import {
  AiGatewayService,
  type AiObjectResult,
} from '../ai/ai-gateway.service';
import { BackworkService } from '../backwork.service';

/**
 * How one call ended. `ok` when any part of it was answered: a file or page
 * that wasn't is left out of the list, and the device carries on without it
 * (the file keeps what its name says; the page waits for a person to look).
 */
export type BackworkAiStatus =
  'ok' | 'refused' | 'unavailable' | 'invalid_output';

export interface BackworkSortResult {
  status: BackworkAiStatus;
  files: BackworkSortedFile[];
}

export interface BackworkNamesResult {
  status: BackworkAiStatus;
  pages: Array<BackworkNamesFound & { ref: string }>;
}

interface Caller {
  chapterId: string;
  userId: string;
  signal?: AbortSignal;
}

/**
 * The two things the upload asks AI for (`spec/behavior/backwork.md`): what
 * each file of a folder is, and where the names are on a scanned page. Neither
 * touches a draft: the answers go back to the uploader's device, which covers
 * the names, saves the file and shows every detail for checking.
 *
 * The pages come uncovered, because finding what to cover is the point. They
 * are held for the length of the call and never stored or logged.
 */
@Injectable()
export class BackworkSortService {
  constructor(
    private readonly backwork: BackworkService,
    private readonly gateway: AiGatewayService,
    private readonly consent: AiConsentService,
  ) {}

  async sort(
    input: Caller & {
      files: BackworkSortFile[];
      course?: string;
      now?: Date;
    },
  ): Promise<BackworkSortResult> {
    const { chapterId, userId, files } = input;
    await this.assertAllowed(
      'backwork.sort',
      BACKWORK_SORT_PROMPT_VERSION,
      input,
    );
    const currentYear = (input.now ?? new Date()).getUTCFullYear();
    const [departments, courses, professors] = await Promise.all([
      this.backwork.getDepartments(chapterId),
      this.backwork.getCourses(chapterId),
      this.backwork.getProfessors(chapterId),
    ]);
    const taxonomy = { departments, courses, professors };
    const system = backworkSortSystem(taxonomy, currentYear);
    const chunks: number[][] = [];
    for (let at = 0; at < files.length; at += BACKWORK_SORT_CHUNK) {
      chunks.push(
        files.slice(at, at + BACKWORK_SORT_CHUNK).map((_, i) => at + i),
      );
    }
    const answers = await answeredParts(chunks, (asked) =>
      this.gateway.generateObject(
        'backwork.sort',
        {
          promptVersion: BACKWORK_SORT_PROMPT_VERSION,
          system,
          messages: backworkSortMessages(files, asked, input.course),
          schema: BackworkSortOutputSchema,
          signal: input.signal,
        },
        { chapterId, actingUserId: userId },
      ),
    );
    return {
      status: answers.status,
      files: answers.parts.flatMap(({ item: asked, value }) =>
        checkBackworkSort(value, { all: files, asked, taxonomy, currentYear }),
      ),
    };
  }

  async findNames(
    input: Caller & { pages: BackworkNamesPage[] },
  ): Promise<BackworkNamesResult> {
    const { chapterId, userId, pages } = input;
    await this.assertAllowed(
      'backwork.find-names',
      BACKWORK_NAMES_PROMPT_VERSION,
      input,
    );
    // A call a page: one page's boxes can't be read off another, and a page
    // the provider declines doesn't take the rest with it.
    const answers = await answeredParts(pages, (page) =>
      this.gateway.generateObject(
        'backwork.find-names',
        {
          promptVersion: BACKWORK_NAMES_PROMPT_VERSION,
          system: backworkNamesSystem(),
          messages: backworkNamesMessages(page),
          schema: BackworkNamesOutputSchema,
          signal: input.signal,
        },
        { chapterId, actingUserId: userId },
      ),
    );
    return {
      status: answers.status,
      pages: answers.parts.map(({ item: page, value }) => ({
        ref: page.ref,
        ...checkBackworkNames(value, page),
      })),
    };
  }

  /** Before anything is read, so a member who said No costs nothing. */
  private async assertAllowed(
    task: 'backwork.sort' | 'backwork.find-names',
    promptVersion: string,
    { chapterId, userId }: Caller,
  ): Promise<void> {
    const entry = aiCatalogEntry(task);
    const decision = await this.consent.check({
      chapterId,
      actingUserId: userId,
      task,
      family: entry.family,
      provider: entry.provider,
      model: entry.model,
      promptVersion,
    });
    if (!decision.allowed) throw aiConsentRefusal(decision.reason);
  }
}

/**
 * Asks for every item side by side and keeps what came back. One that threw
 * is left out when another was answered; when none was, its error is the
 * call's, so a broken provider is an error and not an empty sort.
 */
async function answeredParts<Item, Value>(
  items: readonly Item[],
  ask: (item: Item) => Promise<AiObjectResult<Value>>,
): Promise<{
  status: BackworkAiStatus;
  parts: Array<{ item: Item; value: Value }>;
}> {
  const settled = await Promise.allSettled(items.map((item) => ask(item)));
  const parts: Array<{ item: Item; value: Value }> = [];
  let status: BackworkAiStatus | undefined;
  settled.forEach((result, index) => {
    if (result.status === 'rejected') return;
    if (result.value.status === 'ok') {
      parts.push({ item: items[index], value: result.value.value });
    } else {
      status ??= result.value.status;
    }
  });
  if (parts.length > 0) return { status: 'ok', parts };
  if (status) return { status, parts };
  const failed = settled.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  return { status: 'ok', parts };
}
