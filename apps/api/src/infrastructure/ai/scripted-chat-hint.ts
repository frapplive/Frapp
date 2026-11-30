import type { LanguageModelRequest } from '#domain/adapters/language-model.interface';
import { dayIn, timeIn } from './scripted-act';
import type { ScriptedReply } from './scripted-language-model';

/**
 * What the scripted adapter answers for `chat.hint` in the running app
 * (`AI_PROVIDER=scripted`) and in the evals, so a hint can be walked end to
 * end with no key. Not a model: a message with a day and an "at" time is an
 * event; its name is the chapter's recent event name that holds a word of a
 * mentioned role ("Cabinet" finds "Cabinet Meeting"), else "<role> meeting".
 * When the prompt offers to-dos, a message that is no event and asks
 * someone to do something ("can you book the bus by Friday") is a task
 * named by what follows the asking words (#6301).
 */
export function scriptedChatHint(request: LanguageModelRequest): ScriptedReply {
  const content = request.messages.at(-1)?.content ?? '';
  const said = /^Message: (.*)$/m.exec(content)?.[1] ?? '';
  const listAfter = (heading: string) => {
    const part = content.split(`${heading}\n`)[1] ?? '';
    return [...part.split('\n\n')[0].matchAll(/^- (.+)$/gm)].map(
      (match) => match[1],
    );
  };
  const roles = listAfter('Roles and tiers it mentions:');
  const names = listAfter("The chapter's recent event names:");
  const today =
    /Today is (\d{4}-\d{2}-\d{2})/.exec(request.system ?? '')?.[1] ??
    new Date().toISOString().slice(0, 10);

  const date = dayIn(said, today);
  const start = timeIn(said);
  const known = roles
    .map((role) => {
      const word = role.toLowerCase().split(' ')[0];
      return names.find((name) =>
        name.toLowerCase().split(/\s+/).includes(word),
      );
    })
    .find((name) => name !== undefined);
  const title = known ?? (roles[0] ? `${roles[0]} meeting` : null);
  const isEvent = date !== null && start !== null && title !== null;
  const todo =
    !isEvent && (request.system ?? '').includes('"create_task"')
      ? todoTitle(said)
      : null;
  if (todo) {
    const plan = {
      action: 'create_task',
      people: [] as string[],
      everyone_who_attended: false,
      event_name: null,
      date,
      start_time: start,
      end_time: null,
      amount: null,
      title: todo,
      details: null,
      location: null,
      required: null,
      repeats: null,
    };
    return { text: JSON.stringify(plan), object: plan };
  }
  const plan = {
    action: isEvent ? 'create_event' : 'none',
    people: [] as string[],
    everyone_who_attended: false,
    event_name: null,
    date: isEvent ? date : null,
    start_time: isEvent ? start : null,
    end_time: null,
    amount: null,
    title: isEvent ? title : null,
    details: null,
    location: null,
    required: null,
    repeats: null,
  };
  return { text: JSON.stringify(plan), object: plan };
}

/** "@Jordan can you book the bus by Friday" → "Book the bus". */
function todoTitle(said: string): string | null {
  const asked =
    /\b(?:can|could|would|will)\s+(?:you|someone|somebody|anyone)\s+(?:please\s+)?(.+)$/i.exec(
      said,
    )?.[1] ??
    /\bplease\s+(.+)$/i.exec(said)?.[1] ??
    null;
  if (!asked) return null;
  const what = asked
    .replace(
      /\s+(?:by|before|on|for|this|next|tomorrow|tonight|today)\b.*$/i,
      '',
    )
    .replace(/[?.!]+$/, '')
    .trim();
  return what ? what[0].toUpperCase() + what.slice(1) : null;
}
