# Network resilience & message delivery

What must stay true when the connection is slow, drops, or comes back.
Each page holds rules that span more than one path, or that look like mistakes and are not. The code, its comments and its tests are the record of the rest.
The old text is in Git history at `d12b766`.
Before changing realtime or connection code, also read [`.claude/skills/realtime-resilience/SKILL.md`](../../../.claude/skills/realtime-resilience/SKILL.md), whose numbered rules code comments cite.

| Page                                          | What it holds                                                         |
| --------------------------------------------- | --------------------------------------------------------------------- |
| [Guiding principles](principles.md)           | The five lines the rest follow from                                   |
| [Connection state](connection-state.md)       | What counts as offline, what a member may still do, the one indicator |
| [Message delivery](message-delivery.md)       | Sending, receiving, order                                             |
| [API retries](api-retry.md)                   | What is sent again, and for how long a request may run                |
| [Realtime connection](realtime-connection.md) | Joining, leaving and a refused join                                   |
| [Uploads](uploads.md)                         | Files on a slow link                                                  |
| [Caching](caching.md)                         | What is kept on a device, and whose it is                             |
| [Performance budgets](performance-budgets.md) | The first-paint budgets, and how to measure                           |

## Form submission resilience

- When two people save the same thing at once, the last save wins. This is accepted, except where a write names the state it expects.
