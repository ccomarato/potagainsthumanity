/**
 * MaxMind GeoLite2 local IP geolocation, dormant until
 * credentials are configured.
 *
 * When MD_MAXMIND_ACCOUNT_ID and MD_MAXMIND_LICENSE_KEY are set,
 * the GeoLite2-City database is downloaded from MaxMind, cached
 * on disk, refreshed when it is more than ~3.5 days old (MaxMind
 * publishes Tuesdays and Fridays; the GeoLite license requires
 * deleting versions older than 30 days, which the atomic
 * replace below satisfies), and lookups happen in-process. No
 * visitor IP ever leaves this server, and only country/region/
 * city are returned for storage — never the IP itself.
 *
 * When the credentials are absent the whole module is inert:
 * lookup() returns undefined and geo columns stay null.
 * Every failure is logged and swallowed; geo must never break
 * or stall a page view.
 *
 * Attribution (GeoLite license): this product includes GeoLite2
 * data created by MaxMind, available from https://www.maxmind.com
 * — the admin stats page carries that line.
 */

import { promises as fs } from "fs";
import * as https from "https";
import * as os from "os";
import * as path from "path";
import { gunzipSync } from "zlib";

import maxmind from "maxmind";
import type { CityResponse, Reader } from "maxmind";

import * as Logging from "../logging.js";

export interface GeoResult {
  country?: string;
  /** ISO 3166-1 alpha-2 code, for matching map polygons. */
  countryCode?: string;
  region?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
}

const EDITION = "GeoLite2-City";
const DOWNLOAD_URL = `https://download.maxmind.com/geoip/databases/${EDITION}/download?suffix=tar.gz`;
/** Refresh when the cached database is older than this. */
const MAX_AGE_MS = 3.5 * 24 * 60 * 60 * 1000;
/** How often to check whether a refresh is due. */
const CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;

/**
 * Extract the first `.mmdb` file from a gzipped tar archive.
 * MaxMind ships `GeoLite2-City_YYYYMMDD/GeoLite2-City.mmdb`
 * plus license/readme files; a minimal ustar reader is enough
 * and avoids a tar dependency for one known archive shape.
 */
export const extractMmdb = (tarGz: Buffer): Buffer | undefined => {
  const tar = gunzipSync(tarGz as unknown as Uint8Array);
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    const name = header
      .subarray(0, 100)
      .toString("utf8")
      .replace(/\0.*$/, "");
    if (name === "") {
      break;
    }
    const sizeText = header
      .subarray(124, 136)
      .toString("utf8")
      .replace(/\0.*$/, "")
      .trim();
    const size = parseInt(sizeText, 8);
    if (!Number.isFinite(size)) {
      break;
    }
    const dataStart = offset + 512;
    if (name.endsWith(".mmdb")) {
      return tar.subarray(dataStart, dataStart + size) as Buffer;
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return undefined;
};

export class GeoLookup {
  private reader: Reader<CityResponse> | undefined;
  private refreshing = false;

  private constructor(
    private readonly accountId: string,
    private readonly licenseKey: string,
    private readonly cacheDir: string,
  ) {}

  private get dbPath(): string {
    return path.join(this.cacheDir, `${EDITION}.mmdb`);
  }

  /**
   * Create from the environment, or undefined when MaxMind
   * credentials are not configured (the dormant default).
   * Kicks off the initial load/refresh in the background.
   */
  public static fromEnvironment(): GeoLookup | undefined {
    // Trim ends only: grouped license keys contain internal
    // spaces that are part of the key.
    const accountId = process.env["MD_MAXMIND_ACCOUNT_ID"]?.trim();
    const licenseKey = process.env["MD_MAXMIND_LICENSE_KEY"]?.trim();
    if (
      accountId === undefined ||
      accountId === "" ||
      licenseKey === undefined ||
      licenseKey === ""
    ) {
      return undefined;
    }
    const cacheDir =
      process.env["MD_MAXMIND_CACHE_DIR"] ??
      path.join(os.tmpdir(), "pot-geoip");
    // Safe diagnostic: lengths and suffix only, never values.
    Logging.logger.info(
      `MaxMind credentials present: account ID length ${accountId.length}, ` +
        `license key length ${licenseKey.length}, ` +
        `ends with _mmk: ${licenseKey.endsWith("_mmk")}.`,
    );
    const geo = new GeoLookup(accountId, licenseKey, cacheDir);
    void geo.ensureFresh();
    const timer = setInterval(() => {
      void geo.ensureFresh();
    }, CHECK_INTERVAL_MS);
    timer.unref();
    return geo;
  }

  /** Country/region/city for an IP, or undefined. Never throws. */
  public lookup(ip: string): GeoResult | undefined {
    if (this.reader === undefined || ip === "") {
      return undefined;
    }
    try {
      // Strip an IPv4-mapped IPv6 prefix so the reader sees the
      // address MaxMind indexed.
      const address = ip.replace(/^::ffff:/i, "");
      const result = this.reader.get(address);
      if (result === null) {
        return undefined;
      }
      return {
        country: result.country?.names.en,
        countryCode:
          result.country?.iso_code ?? result.registered_country?.iso_code,
        region: result.subdivisions?.[0]?.names.en,
        city: result.city?.names.en,
        latitude: result.location?.latitude,
        longitude: result.location?.longitude,
      };
    } catch {
      return undefined;
    }
  }

  /** Load the cached database, downloading first if missing/stale. */
  private async ensureFresh(): Promise<void> {
    if (this.refreshing) {
      return;
    }
    this.refreshing = true;
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
      const stat = await fs.stat(this.dbPath).catch(() => undefined);
      const stale =
        stat === undefined || Date.now() - stat.mtimeMs > MAX_AGE_MS;
      if (stale) {
        await this.download();
      }
      this.reader = await maxmind.open<CityResponse>(this.dbPath, {
        cache: { max: 1000 },
      });
      Logging.logger.info("GeoLite2 database loaded for analytics geo.");
    } catch (error) {
      Logging.logException(
        "GeoLite2 unavailable (analytics geo columns stay null):",
        error as Error,
      );
    } finally {
      this.refreshing = false;
    }
  }

  private async download(): Promise<void> {
    const auth = btoa(`${this.accountId}:${this.licenseKey}`);
    const archive = await new Promise<Buffer>((resolve, reject) => {
      const request = https.get(
        DOWNLOAD_URL,
        { headers: { Authorization: `Basic ${auth}` } },
        (response) => {
          const status = response.statusCode ?? 0;
          if (status >= 300 && status < 400 && response.headers.location) {
            // MaxMind redirects to a signed download URL.
            https
              .get(response.headers.location, (redirected) => {
                const chunks: Buffer[] = [];
                redirected.on("data", (chunk: Buffer) =>
                  chunks.push(chunk),
                );
                redirected.on("end", () =>
                  resolve(Buffer.concat(chunks as never[])),
                );
                redirected.on("error", reject);
              })
              .on("error", reject);
            return;
          }
          if (status !== 200) {
            reject(
              new Error(
                `MaxMind download failed: ${status} ${response.statusMessage ?? ""}`,
              ),
            );
            response.resume();
            return;
          }
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () =>
            resolve(Buffer.concat(chunks as never[])),
          );
          response.on("error", reject);
        },
      );
      request.on("error", reject);
    });
    const mmdb = extractMmdb(archive);
    if (mmdb === undefined) {
      throw new Error("MaxMind archive contained no .mmdb file.");
    }
    // Atomic replace: the old version is gone the moment the new
    // one lands, which also satisfies the license's requirement
    // to delete superseded versions.
    const tempPath = `${this.dbPath}.tmp`;
    await fs.writeFile(tempPath, mmdb as unknown as Uint8Array);
    await fs.rename(tempPath, this.dbPath);
  }
}
