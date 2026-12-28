import HttpStatus from "http-status-codes";

import * as Errors from "../errors.js";

export interface Details extends Errors.Details {
  reason: string;
}

export class InvalidActionError extends Errors.MassiveDecksError<Details> {
  public readonly status = HttpStatus.BAD_REQUEST;
  public readonly reason: string;

  public constructor(reason: string) {
    super(`Bad request: ${reason}`);
    this.reason = reason;
    Error.captureStackTrace(this, InvalidActionError);
  }

  public details: () => Details = () => ({
    error: "InvalidAction",
    reason: this.reason,
  });
}

/** Soft abuse rate limit tripped; the player may retry shortly. */
export class RateLimitedError extends Errors.MassiveDecksError<Details> {
  public readonly status = HttpStatus.TOO_MANY_REQUESTS;
  public readonly reason: string;

  public constructor(reason: string) {
    super(reason);
    this.reason = reason;
    Error.captureStackTrace(this, RateLimitedError);
  }

  public details: () => Details = () => ({
    error: "RateLimited",
    reason: this.reason,
  });
}
