import { CHAPTER_AGENT_TOOLS } from './tools-chapter';
import { CONVERSATION_AGENT_TOOLS } from './tools-conversations';
import { SearchHelpTool } from './tools-help/search-help.tool';

/**
 * Every tool Ask may read with, in the order a model is shown them:
 * conversations and records, then people, tasks, events and standing, then
 * how to use Frapp. `AskModule` hands the loop exactly this list, and the
 * consent sheet's check, the provider's schema check and the evals read it
 * too, so a tool added to it is held to all of them.
 */
export const ASK_READ_TOOLS = [
  ...CONVERSATION_AGENT_TOOLS,
  ...CHAPTER_AGENT_TOOLS,
  SearchHelpTool,
] as const;
