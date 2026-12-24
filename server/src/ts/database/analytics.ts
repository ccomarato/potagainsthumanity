/**
 * Pure helpers for the dormant analytics layer: user-agent
 * parsing, bot detection, privacy-preserving visitor hashing,
 * and classifying virtual-player chat lines by category.
 *
 * Nothing here touches the database or the network, and nothing
 * here ever sees a raw IP address beyond hashing it: the visitor
 * hash is a daily-salted HMAC of IP + user agent, so uniques can
 * be counted within a day without storing anything that
 * identifies a visitor across days.
 */

import { createHash, createHmac } from "crypto";

import * as TrashTalk from "../games/rules/trash-talk.js";

export interface UserAgentInfo {
  device: string;
  browser: string;
  os: string;
  isBot: boolean;
}

const BOT_PATTERN =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|twitterbot|discordbot|telegrambot|whatsapp|preview|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests|go-http-client|axios|node-fetch/i;

/** Parse a user-agent string into coarse device/browser/OS buckets. */
export const parseUserAgent = (ua: string | undefined): UserAgentInfo => {
  const agent = ua ?? "";
  const isBot = agent === "" || BOT_PATTERN.test(agent);

  let os = "Unknown";
  if (/iphone|ipad|ipod/i.test(agent)) {
    os = "iOS";
  } else if (/android/i.test(agent)) {
    os = "Android";
  } else if (/windows/i.test(agent)) {
    os = "Windows";
  } else if (/mac os x|macintosh/i.test(agent)) {
    os = "macOS";
  } else if (/cros/i.test(agent)) {
    os = "ChromeOS";
  } else if (/linux/i.test(agent)) {
    os = "Linux";
  }

  let device = "Desktop";
  if (/ipad|tablet|kindle|silk/i.test(agent)) {
    device = "Tablet";
  } else if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(agent)) {
    device = "Mobile";
  } else if (/android/i.test(agent)) {
    // Android without "Mobile" is usually a tablet.
    device = "Tablet";
  }
  if (isBot) {
    device = "Bot";
  }

  let browser = "Unknown";
  if (/edg(a|ios)?\//i.test(agent)) {
    browser = "Edge";
  } else if (/opr\/|opera/i.test(agent)) {
    browser = "Opera";
  } else if (/samsungbrowser/i.test(agent)) {
    browser = "Samsung Internet";
  } else if (/firefox|fxios/i.test(agent)) {
    browser = "Firefox";
  } else if (/crios|chrome|chromium/i.test(agent)) {
    browser = "Chrome";
  } else if (/safari/i.test(agent)) {
    browser = "Safari";
  }

  return { device, browser, os, isBot };
};

/**
 * Daily-salted visitor hash. The salt is an HMAC of the date
 * under the server secret, so the hash is stable within a day
 * (even across restarts), useless the next day, and cannot be
 * reversed to an IP without the secret. The raw IP is never
 * stored anywhere.
 */
export const visitorHash = (
  ip: string,
  userAgent: string,
  secret: string,
  now: Date = new Date(),
): string => {
  const day = now.toISOString().slice(0, 10);
  const salt = createHmac("sha256", secret)
    .update(`visitor-salt:${day}`)
    .digest("hex");
  return createHash("sha256")
    .update(`${salt}:${ip}:${userAgent}`)
    .digest("hex");
};

/** Host part of a referrer URL, or undefined when unparseable/absent. */
export const referrerHost = (
  referrer: string | undefined,
): string | undefined => {
  if (referrer === undefined || referrer === "") {
    return undefined;
  }
  try {
    return new URL(referrer).hostname || undefined;
  } catch {
    return undefined;
  }
};

/** Game code from an invite path like `/?join=ABCD`, if present. */
export const gameCodeFromPath = (path: string): string | undefined => {
  const match = /[?&]join=([A-Za-z0-9_-]{1,32})/.exec(path);
  return match?.[1]?.toUpperCase();
};

/**
 * Category lookup for virtual lines, built once from the same
 * content snapshot that seeds the database: a virtual's own
 * lines by category, the shared pools, rare lines, reactions,
 * and Pope facts. Lines are matched exactly; a line that appears
 * in several places prefers the speaker's own category.
 */
let lineCategories: Map<string, string> | undefined;
let ownLineCategories: Map<string, string> | undefined;

const buildLineCategories = (): void => {
  lineCategories = new Map();
  ownLineCategories = new Map();
  const trash = TrashTalk.contentSnapshot();
  const add = (line: string, category: string): void => {
    if (!lineCategories?.has(line)) {
      lineCategories?.set(line, category);
    }
  };
  for (const [name, lines] of Object.entries(trash.players)) {
    for (const [category, categoryLines] of Object.entries(lines)) {
      for (const line of categoryLines) {
        ownLineCategories.set(`${name}\n${line}`, category);
        add(line, category);
      }
    }
  }
  for (const [category, lines] of Object.entries(trash.pools)) {
    for (const line of lines) {
      add(line, category);
    }
  }
  for (const line of trash.rareWinRound) {
    add(line, "winRound");
  }
  for (const line of trash.rareLoseRound) {
    add(line, "loseRound");
  }
  for (const reaction of trash.reactions) {
    for (const line of reaction.lines) {
      add(line, `reaction:${reaction.situation}`);
    }
  }
};

/**
 * Best-effort category for a line a virtual player just said.
 * Pope facts are recognized by their "In the year …" opening;
 * anything unmatched (address replies quoting a card, join
 * greetings with names substituted, …) is "other".
 */
export const classifyVirtualLine = (
  virtualName: string,
  line: string,
): string => {
  if (lineCategories === undefined) {
    buildLineCategories();
  }
  const own = ownLineCategories?.get(`${virtualName}\n${line}`);
  if (own !== undefined) {
    return own;
  }
  if (/^In the year \d+,/.test(line)) {
    return "popeFact";
  }
  return lineCategories?.get(line) ?? "other";
};
