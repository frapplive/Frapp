/**
 * The agents the real-question set can be asked of, each behind the one
 * interface (`AgentUnderTest`), built over a gateway the runner meters.
 *
 * One today: `loop`, the product's Ask and its tool loop (#4899).
 *
 * **Another agent.** Add an entry here, or pass
 * `--agent /abs/path/to/module` to the bake-off, where the module exports
 * `createRealQuestionAgent(deps): AgentUnderTest`. The agent gets each
 * question as an `AgentInvocation` carrying `asker`, `from` and `chapter`
 * (`TermChapter`: the records its tools' services read). It must:
 *
 * - make every model call through `deps.gateway`, or nothing is metered and
 *   the `shown-to-model` check sees nothing;
 * - report each tool it ran in `toolCalls`, under the tool's own name;
 * - report the cards it proposed in `proposals` (an empty list when none);
 * - map each citation to the corpus document it quotes.
 */
import type { AiGatewayService } from '../../../src/application/services/ai/ai-gateway.service';
import { createLoopAgent } from '../harness/loop-agent';
import type { AgentUnderTest } from '../harness/types';

export interface RealQuestionAgentDeps {
  gateway: AiGatewayService;
}

export type RealQuestionAgentFactory = (
  deps: RealQuestionAgentDeps,
) => AgentUnderTest;

/**
 * The tool loop (#4899): the product's Ask on its loop path, with every tool
 * the product gives it, over the term chapter (`harness/loop-agent.ts`).
 */
function loop({ gateway }: RealQuestionAgentDeps): AgentUnderTest {
  return createLoopAgent({ gateway, name: 'Ask loop' });
}

export const REAL_QUESTION_AGENTS: Readonly<
  Record<string, RealQuestionAgentFactory>
> = {
  loop,
};

/** An agent by name, or by the absolute path of a module that makes one. */
export function findRealQuestionAgent(name: string): RealQuestionAgentFactory {
  const known = REAL_QUESTION_AGENTS[name];
  if (known) return known;
  if (!name.startsWith('/')) {
    throw new Error(
      `Unknown agent "${name}". Known: ${Object.keys(REAL_QUESTION_AGENTS).join(', ')}, or an absolute module path.`,
    );
  }
  // The path is given at run time and must not be a static dependency.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const loaded = require(name) as {
    createRealQuestionAgent?: RealQuestionAgentFactory;
  };
  if (typeof loaded.createRealQuestionAgent !== 'function') {
    throw new Error(`${name} does not export createRealQuestionAgent()`);
  }
  return loaded.createRealQuestionAgent;
}
