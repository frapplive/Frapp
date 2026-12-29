import { isModuleEnabled } from '@repo/validation';
import { WILDCARD } from '#domain/constants/permissions';

/**
 * What every tool a model can name declares, whether it reads (Ask's tool
 * loop, `agent/agent-tool.ts`) or proposes a change (`../act/act-tool.ts`),
 * and the one rule that decides which of them a member is offered
 * (`frapp-internal/security/ai-injection-controls.mdx` C2, C3, C5): a tool names the
 * permission and module of the route it mirrors, and a member who fails
 * either never sees it.
 */

type AskToolEffect = 'read' | 'propose';

export interface AgentToolSpec {
  /** What the planning call names. `snake_case`. */
  readonly name: string;
  /** One sentence for the planning call: when this tool fits. */
  readonly description: string;
  /** The permission the mirrored route requires of its caller. */
  readonly permission: string;
  /**
   * For a route gated by any one of several permissions
   * (`@RequireAnyOfPermissions`): the others that also let a member use it.
   * Backwork is one: `backwork:upload` or `backwork:admin`.
   */
  readonly alsoPermittedBy?: readonly string[];
  /** The module the mirrored route belongs to, or null for an always-on one. */
  readonly module: string | null;
  readonly effect: AskToolEffect;
}

/** Whether a member who holds `held` passes the mirrored route's permission. */
export function holdsPermissionOf(
  tool: Pick<AgentToolSpec, 'permission' | 'alsoPermittedBy'>,
  held: ReadonlySet<string>,
): boolean {
  return [WILDCARD, tool.permission, ...(tool.alsoPermittedBy ?? [])].some(
    (permission) => held.has(permission),
  );
}

/**
 * Of `tools`, the ones this member may be offered: the mirrored route's
 * permission held (or the wildcard) and its module on. A tool that fails
 * either is never shown to a model, so for that member it does not exist
 * (`frapp-internal/security/ai-injection-controls.mdx` C2).
 */
export function toolsMemberMayUse<
  T extends Pick<AgentToolSpec, 'permission' | 'alsoPermittedBy' | 'module'>,
>(
  tools: readonly T[],
  heldPermissions: ReadonlySet<string>,
  enabledModules: Record<string, boolean> | null,
): T[] {
  return tools.filter(
    (tool) =>
      holdsPermissionOf(tool, heldPermissions) &&
      (tool.module === null || isModuleEnabled(enabledModules, tool.module)),
  );
}
