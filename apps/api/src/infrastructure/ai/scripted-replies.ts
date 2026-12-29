import { scriptedActMatch, scriptedActPlan } from './scripted-act';
import { scriptedAgendaSuggest } from './scripted-agenda-suggest';
import { scriptedAskDictation } from './scripted-ask-dictation';
import { scriptedAskAgent } from './scripted-ask';
import { scriptedChatCatchUp } from './scripted-chat-catch-up';
import { scriptedChatHint } from './scripted-chat-hint';
import type { ScriptedReplies } from './scripted-language-model';
import { scriptedTaskExtensionReason } from './scripted-task-extension-reason';
import {
  scriptedMinutesDraft,
  scriptedMinutesNotes,
  scriptedMinutesPrivate,
  scriptedMinutesTasks,
} from './scripted-minutes-draft';

/**
 * The canned replies the scripted adapter gives in the running app, by task.
 *
 * A feature that adds a catalog task adds its script here, so the feature
 * can be walked locally with `AI_PROVIDER=scripted` and no
 * key. A script should read like a real model's answer to the request it is
 * handed: derive it from the request (the notes, the sources) where that
 * makes the screen believable, and keep it deterministic.
 *
 * Tests and the eval suite pass their own scripts to the adapter and do not
 * read this map.
 */
export const SCRIPTED_REPLIES: ScriptedReplies = {
  'act.plan': scriptedActPlan,
  'act.match': scriptedActMatch,
  'agenda.suggest': scriptedAgendaSuggest,
  'ask.agent': scriptedAskAgent,
  'ask.dictation': scriptedAskDictation,
  'chat.catch-up': scriptedChatCatchUp,
  'chat.hint': scriptedChatHint,
  'minutes.draft': scriptedMinutesDraft,
  'minutes.notes': scriptedMinutesNotes,
  'minutes.private': scriptedMinutesPrivate,
  'minutes.tasks': scriptedMinutesTasks,
  'tasks.extension-reason': scriptedTaskExtensionReason,
  'transcript.private': scriptedMinutesPrivate,
};
