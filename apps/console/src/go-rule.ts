/**
 * The rule a plan agent sets `new_decision` by: the same words in the plan start's steps (starts.ts START_STEPS), the
 * post_plan tool and the refusal that asks for it, so they cannot drift. Apart from goes.ts so starts.ts can say it without
 * importing what goes.ts reads (agent-talk.ts imports starts.ts).
 */
export const NEW_DECISION_RULE =
  '"new_decision" is true when the plan picks between product or design options the parent\'s plan did not settle, adds scope the parent did not name, or touches a raise-first area from AGENTS.md § ADR discipline (pricing and billing, legal or App Store copy, the product name and emblem, security and data deletion, production, removing a feature). Otherwise it is false, and the build starts on the parent\'s go with no card.';
