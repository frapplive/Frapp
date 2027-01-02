import { connectionMonitor } from "@/lib/connection/monitor";
import { createMonitorNetworkState } from "./network-state";

/**
 * Whether the phone is online, as everything that sends in chat asks: the
 * outbox, the realtime manager, and the photos on their way up. One for the
 * process, so no two of them can disagree.
 */
export const chatNetworkState = createMonitorNetworkState(connectionMonitor);
