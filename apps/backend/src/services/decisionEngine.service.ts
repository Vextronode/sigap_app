/**
 * Decision Engine — menentukan level kesiapsiagaan dari status tsunami dan
 * seluruh gempa relevan yang masih aktif.
 *
 * Sumber gempa (lihat alert.scheduler.ts): `EarthquakeService.getActiveEvents()`,
 * yaitu gempa yang sudah lolos filter relevansi Desa Cibenda.
 *
 * Setiap gempa aktif selama 24 jam sejak waktu kejadiannya. Level gempa adalah
 * level tertinggi di antara gempa yang masih aktif, sehingga gempa susulan yang
 * lebih kecil tidak menurunkan level selama gempa penentu masih aktif (ADR-046).
 */

import { AlertLevel } from "../../generated/prisma/enums.js";
import { ALERT_ACTIVE_MAX_AGE_MS, ESTIMATED_TSUNAMI_SOURCE } from "../config/alertRules.js";
import { isFeltNearVillage } from "../utils/bmkgEarthquake.util.js";
import type { EarthquakeInfo } from "../types/earthquake.types.js";
import type { DecisionInput, DecisionResult, TsunamiStatus } from "../types/alert.types.js";

export const LEVEL_RANK: Record<AlertLevel, number> = {
  [AlertLevel.GREEN]: 0,
  [AlertLevel.YELLOW]: 1,
  [AlertLevel.ORANGE]: 2,
  [AlertLevel.RED]: 3,
};

const eventTimeMs = (earthquake: EarthquakeInfo) => new Date(earthquake.updatedAt).getTime();

const ESTIMATE_SUFFIX = "berpotensi tsunami (estimasi dari data BMKG)";

/** Gempa asal estimasi tsunami, dicocokkan dari waktu kejadian. */
const findEstimateOrigin = (
  tsunami: DecisionInput["tsunami"],
  earthquakes: DecisionInput["earthquakes"]
): EarthquakeInfo | null =>
  tsunami?.source === ESTIMATED_TSUNAMI_SOURCE && tsunami.eventTime
    ? (earthquakes ?? []).find((earthquake) => earthquake.updatedAt === tsunami.eventTime) ?? null
    : null;

/** Deskripsi singkat status tsunami untuk alert, push, dan SID. */
const describeTsunami = (
  tsunami: NonNullable<DecisionInput["tsunami"]>,
  origin: EarthquakeInfo | null
): string => {
  if (tsunami.source !== ESTIMATED_TSUNAMI_SOURCE) {
    return `BMKG menetapkan status ${tsunami.status} tsunami untuk wilayah Pangandaran.`;
  }
  const subject = origin ? `Gempa M${origin.magnitude}` : "Gempa";
  return `${subject} ${ESTIMATE_SUFFIX}.`;
};

/**
 * Status tsunami (resmi InaTEWS via override manual, ATAU estimasi
 * SIGAP dari data gempa — lihat BmkgService.getTsunamiStatus()).
 */
// UNKNOWN tidak menaikkan level; ketersediaan data ditangani getCurrentAlert (ADR-043).
const evaluateTsunami = (
  tsunami: DecisionInput["tsunami"],
  origin: EarthquakeInfo | null
): DecisionResult | null => {
  if (!tsunami || tsunami.status === "NORMAL" || tsunami.status === "UNKNOWN") return null;

  const tsunamiLevelMap: Record<Exclude<TsunamiStatus, "NORMAL" | "UNKNOWN">, AlertLevel> = {
    AWAS: AlertLevel.RED,
    SIAGA: AlertLevel.ORANGE,
    WASPADA: AlertLevel.YELLOW,
  };

  return {
    level: tsunamiLevelMap[tsunami.status],
    source: tsunami.source,
    description: describeTsunami(tsunami, origin),
    ...(tsunami.eventTime ? { sourceEventTime: tsunami.eventTime } : {}),
  };
};

/** Level satu gempa, atau null bila sudah berumur lebih dari 24 jam. */
const assessEarthquake = (earthquake: EarthquakeInfo): AlertLevel | null => {
  const ageMs = Date.now() - eventTimeMs(earthquake);
  if (!(ageMs <= ALERT_ACTIVE_MAX_AGE_MS)) return null;
  return isFeltNearVillage(earthquake.feltAreas) ? AlertLevel.ORANGE : AlertLevel.YELLOW;
};

const describeEarthquake = (earthquake: EarthquakeInfo, level: AlertLevel): string =>
  level === AlertLevel.ORANGE
    ? `Gempa M${earthquake.magnitude} dirasakan di sekitar Desa Cibenda.`
    : `Gempa M${earthquake.magnitude} terdeteksi di sekitar Desa Cibenda, belum dilaporkan dirasakan.`;

/**
 * Rentetan gempa: level tertinggi di antara gempa aktif. Deskripsi memakai gempa
 * terbesar pada level tersebut; masa aktif memakai kejadian terbaru pada level itu,
 * sehingga gempa susulan dengan level sama memperpanjang alert.
 */
const evaluateEarthquakes = (
  earthquakes: DecisionInput["earthquakes"]
): { result: DecisionResult; determining: EarthquakeInfo } | null => {
  const active = (earthquakes ?? [])
    .map((event) => ({ event, level: assessEarthquake(event) }))
    .filter((item): item is { event: EarthquakeInfo; level: AlertLevel } => item.level !== null);

  if (active.length === 0) return null;

  const topRank = Math.max(...active.map((item) => LEVEL_RANK[item.level]));
  const atTopLevel = active.filter((item) => LEVEL_RANK[item.level] === topRank);
  const latestAtTop = atTopLevel.reduce((latest, item) =>
    eventTimeMs(item.event) > eventTimeMs(latest.event) ? item : latest
  );
  const largestAtTop = atTopLevel.reduce((largest, item) =>
    item.event.magnitude > largest.event.magnitude ||
    (item.event.magnitude === largest.event.magnitude &&
      eventTimeMs(item.event) > eventTimeMs(largest.event))
      ? item
      : largest
  );
  const startedAt = Math.min(...active.map((item) => eventTimeMs(item.event)));

  return {
    determining: largestAtTop.event,
    result: {
      level: latestAtTop.level,
      source: "BMKG",
      description: describeEarthquake(largestAtTop.event, largestAtTop.level),
      sequence: {
        eventTime: latestAtTop.event.updatedAt,
        levelMaxMagnitude: largestAtTop.event.magnitude,
        startedAt: new Date(startedAt).toISOString(),
        eventCount: active.length,
        maxMagnitude: Math.max(...active.map((item) => item.event.magnitude)),
      },
    },
  };
};

export class DecisionEngineService {
  /**
   * Level akhir = level tertinggi antara tsunami dan gempa (ADR-040).
   * Bila sama tinggi, status tsunami yang dipakai. Bila gempa lebih tinggi,
   * informasi tsunami tetap disertakan pada deskripsi; bila gempa penentu juga
   * gempa asal estimasi, keduanya digabung dalam satu kalimat.
   */
  static evaluate(input: DecisionInput): DecisionResult {
    const origin = findEstimateOrigin(input.tsunami, input.earthquakes);
    const tsunami = evaluateTsunami(input.tsunami, origin);
    const evaluated = evaluateEarthquakes(input.earthquakes);
    const earthquake = evaluated?.result ?? null;

    if (tsunami && evaluated && LEVEL_RANK[evaluated.result.level] > LEVEL_RANK[tsunami.level]) {
      const earthquake = evaluated.result;
      const description =
        origin === evaluated.determining
          ? `${earthquake.description.replace(/\.$/, "")} dan ${ESTIMATE_SUFFIX}.`
          : `${earthquake.description} ${tsunami.description}`;
      return { ...earthquake, description };
    }

    const result = tsunami ?? earthquake;
    if (result) return result;

    return {
      level: AlertLevel.GREEN,
      source: "BMKG",
      description: "Tidak terdapat peringatan resmi BMKG.",
    };
  }
}
