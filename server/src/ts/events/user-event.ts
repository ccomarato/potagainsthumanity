import type { Sync } from "./user-event/sync.js";
import type { ReportReceived } from "./user-event/report-received.js";

/**
 * An event that should be sent to all users.
 */
export type UserEvent = Sync | ReportReceived;
