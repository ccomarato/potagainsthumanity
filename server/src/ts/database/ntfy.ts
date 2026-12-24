/**
 * ntfy phone notification when a new lobby is created.
 * Topic comes from MD_NTFY_TOPIC; absent/empty disables the
 * feature. The topic is a secret: never log it. Failures are
 * logged and swallowed; notifications must never block or
 * break lobby creation.
 */

import * as https from "https";

import * as Logging from "../logging.js";

export const ntfyTopic = (): string | undefined => {
  const topic = process.env["MD_NTFY_TOPIC"]?.trim();
  return topic === undefined || topic === "" ? undefined : topic;
};

export const notifyNewLobby = (
  gameCode: string,
  lobbyName: string,
  createdBy: string | undefined,
): void => {
  const topic = ntfyTopic();
  if (topic === undefined) {
    return;
  }
  const joinUrl = `https://pot.webswerve.com/?join=${encodeURIComponent(gameCode)}`;
  const body =
    `${lobbyName}` +
    (createdBy !== undefined ? ` — created by ${createdBy}` : "") +
    `\nGame code: ${gameCode}\n${joinUrl}`;
  const request = https.request(
    `https://ntfy.sh/${encodeURIComponent(topic)}`,
    {
      method: "POST",
      headers: {
        Title: "New PoT game",
        Click: joinUrl,
        Tags: "game_die",
        "Content-Type": "text/plain; charset=utf-8",
      },
      timeout: 10000,
    },
    (response) => {
      response.resume();
      if ((response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300) {
        Logging.logger.info(`ntfy notification sent for game ${gameCode}.`);
      } else {
        Logging.logger.error(
          `ntfy notification failed for game ${gameCode}: ${response.statusCode}`,
        );
      }
    },
  );
  request.on("timeout", () => request.destroy(new Error("ntfy timeout")));
  request.on("error", (error) =>
    Logging.logException("ntfy notification failed:", error),
  );
  request.end(body);
};
