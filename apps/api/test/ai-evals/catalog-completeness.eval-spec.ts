/**
 * Catalog completeness gate: every LLM generation task in `AI_MODEL_CATALOG`
 * must have a registered scripted eval suite under `test/ai-evals/`.
 *
 * Adding a new `structured`, `cited`, or `agent` task to `AI_MODEL_CATALOG`
 * without adding and mapping its eval suite fails CI here.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AI_MODEL_CATALOG,
  type AiAgentTaskName,
  type AiCitedTaskName,
  type AiStructuredTaskName,
} from '#domain/constants/ai-model-catalog';

type GenerationTaskName =
  AiStructuredTaskName | AiCitedTaskName | AiAgentTaskName;

/**
 * Every generation task in `AI_MODEL_CATALOG` mapped to the scripted eval
 * suite(s) that exercise it offline in CI.
 */
const TASK_EVAL_SPECS: Readonly<Record<GenerationTaskName, readonly string[]>> =
  {
    'minutes.draft': ['minutes-draft.eval-spec.ts'],
    'minutes.notes': ['minutes-notes.eval-spec.ts'],
    'minutes.suggest-tasks': ['bake-off.eval-spec.ts'],
    'agenda.suggest': ['agenda-suggest.eval-spec.ts'],
    'ask.plan': ['ask-agent.eval-spec.ts'],
    'ask.answer': ['adversarial.eval-spec.ts', 'ask-agent.eval-spec.ts'],
    'ask.agent': ['adversarial.eval-spec.ts', 'loop-agent.eval-spec.ts'],
    'ask.dictation': ['ask-dictation.eval-spec.ts'],
    'act.plan': ['act-agent.eval-spec.ts'],
    'act.match': ['act-agent.eval-spec.ts'],
    'chat.hint': ['chat-hint.eval-spec.ts'],
    'chat.catch-up': ['chat-catch-up.eval-spec.ts'],
    'nudges.write': ['member-nudge.eval-spec.ts'],
    'tasks.extension-reason': ['task-extension-reason.eval-spec.ts'],
    'backwork.fill': ['backwork-fill.eval-spec.ts'],
  };

function catalogGenerationTasks(): string[] {
  return Object.entries(AI_MODEL_CATALOG)
    .filter(
      ([, entry]) =>
        entry.kind === 'structured' ||
        entry.kind === 'cited' ||
        entry.kind === 'agent',
    )
    .map(([task]) => task)
    .sort();
}

describe('AI_MODEL_CATALOG eval completeness', () => {
  it('maps every generation task in AI_MODEL_CATALOG to a scripted eval suite', () => {
    const catalogTasks = catalogGenerationTasks();
    const mappedTasks = Object.keys(TASK_EVAL_SPECS).sort();

    const uncovered = catalogTasks.filter((task) => !(task in TASK_EVAL_SPECS));
    expect(uncovered).toEqual([]);
    expect(mappedTasks).toEqual(catalogTasks);
  });

  it.each(Object.entries(TASK_EVAL_SPECS))(
    '%s maps to existing eval spec file(s) referencing the task',
    (task, specFiles) => {
      expect(specFiles.length).toBeGreaterThan(0);
      for (const file of specFiles) {
        const fullPath = join(__dirname, file);
        expect(existsSync(fullPath)).toBe(true);
        const content = readFileSync(fullPath, 'utf8');
        expect(content.length).toBeGreaterThan(0);
        expect(content).toContain(task);
      }
    },
  );
});
