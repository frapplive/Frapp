/**
 * Jest setup for the eval project: registers the product's Ask
 * (`loop-agent.ts`) so the behavioural cases run.
 *
 * The model is the scripted one unless `AI_EVALS_MODEL` names a bake-off
 * candidate (`bake-off/candidates.ts`), which puts that model behind the
 * same agent and the same cases (#4311). A paid candidate also needs its
 * credentials and `AI_EVALS_ALLOW_PAID=1`; CI sets none of them. With the
 * scripted model this process runs as `AI_PROVIDER=scripted`, so the
 * gateway has AI to call (`isAiEnabled`) with no key.
 *
 * When `AI_EVALS_AGENT_MODULE` names another agent, this one is not
 * registered, so the named module is what the cases run against.
 */
import { candidateRegistry } from '../bake-off/candidate-registry';
import { findCandidate } from '../bake-off/candidates';
import { SCRIPTED_ASK_REPLIES, createLoopAgent } from './loop-agent';
import { registerAgentUnderTest } from './registry';

const model = process.env.AI_EVALS_MODEL;
const paid = model !== undefined && model !== '' && model !== 'scripted';
if (!paid) process.env.AI_PROVIDER = 'scripted';
if (!process.env.AI_EVALS_AGENT_MODULE) {
  if (paid) {
    const candidate = findCandidate(model);
    const { registry } = candidateRegistry(candidate, SCRIPTED_ASK_REPLIES);
    registerAgentUnderTest(
      createLoopAgent({ registry, name: `Ask + ${candidate.model}` }),
    );
  } else {
    registerAgentUnderTest(createLoopAgent());
  }
}
