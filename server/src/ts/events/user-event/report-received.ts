/**
 * Sent only to the reporter confirming their report was filed.
 * The reported player is never notified.
 */
export interface ReportReceived {
  event: "ReportReceived";
}

export const of = (): ReportReceived => ({ event: "ReportReceived" });
