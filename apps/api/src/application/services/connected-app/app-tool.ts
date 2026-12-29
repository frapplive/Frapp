import type { z } from 'zod';
import type { Chapter } from '#domain/entities/chapter.entity';
import type { Member } from '#domain/entities/member.entity';
import type { AgentToolSpec } from '../ask/ask-tool';
import type { AppAnswer } from './app-answer';

/** Who is asking, all of it from their connection and never from the app. */
export interface AppToolContext {
  chapterId: string;
  userId: string;
  chapter: Chapter;
  member: Member;
  /** What their roles give them; `*` is everything. */
  permissions: ReadonlySet<string>;
  now: Date;
  /** The member's IANA time zone. */
  timeZone: string;
}

/**
 * One question a connected app can ask (#8039). It reads through the services
 * the apps' own pages read through, so it answers what the member could open.
 */
export interface AppTool<Args = unknown> extends Omit<AgentToolSpec, 'effect'> {
  /** What the app shows while it asks: "Your week". */
  readonly title: string;
  readonly input: z.ZodType<Args>;
  run(args: Args, context: AppToolContext): Promise<AppAnswer>;
}
