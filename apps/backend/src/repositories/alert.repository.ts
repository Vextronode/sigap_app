import { prisma } from "../config/prisma.js";
import {
  AlertLevel,
  AlertReviewStatus,
} from "../../generated/prisma/enums.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type {
  AlertRecord,
  AlertReviewStatusLabel,
} from "../types/alert.types.js";

export const REVIEW_STATUS_TO_LABEL: Record<
  AlertReviewStatus,
  AlertReviewStatusLabel
> = {
  [AlertReviewStatus.BELUM_DITINJAU]: "Belum Diverifikasi",
  [AlertReviewStatus.DIKONFIRMASI]: "Dikonfirmasi",
  [AlertReviewStatus.DITOLAK]: "Ditolak",
  [AlertReviewStatus.DITINDAKLANJUTI]: "Ditindaklanjuti",
};

export const LABEL_TO_REVIEW_STATUS: Record<string, AlertReviewStatus> = {
  "Belum Diverifikasi": AlertReviewStatus.BELUM_DITINJAU,
  "Belum Ditinjau": AlertReviewStatus.BELUM_DITINJAU,
  "Dikonfirmasi": AlertReviewStatus.DIKONFIRMASI,
  "Ditolak": AlertReviewStatus.DITOLAK,
  "Ditindaklanjuti": AlertReviewStatus.DITINDAKLANJUTI,
  BELUM_DITINJAU: AlertReviewStatus.BELUM_DITINJAU,
  DIKONFIRMASI: AlertReviewStatus.DIKONFIRMASI,
  DITOLAK: AlertReviewStatus.DITOLAK,
  DITINDAKLANJUTI: AlertReviewStatus.DITINDAKLANJUTI,
};

export const SEVERITY_TO_LABEL: Record<AlertLevel, string> = {
  [AlertLevel.GREEN]: "Aman",
  [AlertLevel.YELLOW]: "Waspada",
  [AlertLevel.ORANGE]: "Siaga",
  [AlertLevel.RED]: "Awas",
};

export const LABEL_TO_SEVERITY: Record<string, AlertLevel> = {
  Aman: AlertLevel.GREEN,
  Waspada: AlertLevel.YELLOW,
  Siaga: AlertLevel.ORANGE,
  Awas: AlertLevel.RED,
  AMAN: AlertLevel.GREEN,
  GREEN: AlertLevel.GREEN,
  WASPADA: AlertLevel.YELLOW,
  YELLOW: AlertLevel.YELLOW,
  SIAGA: AlertLevel.ORANGE,
  ORANGE: AlertLevel.ORANGE,
  AWAS: AlertLevel.RED,
  RED: AlertLevel.RED,
};

export interface AlertFilterParams {
  severity?: AlertLevel;
  reviewStatus?: AlertReviewStatus;
  startDate?: Date;
  endDate?: Date;
  skip?: number;
  take?: number;
}

export function matchAlertToEarthquake(
  alert: { description: string | null; createdAt: Date },
  eqRecords: Array<{ magnitude: number; location: string; shakemap: string | null; eventTime: string; createdAt: Date }>
): { location: string; shakemap: string | null } {
  const magMatch = alert.description?.match(/M(\d+(?:\.\d+)?)/);
  const mag = magMatch ? parseFloat(magMatch[1]) : null;
  const aTime = new Date(alert.createdAt).getTime();

  let bestEq: (typeof eqRecords)[number] | null = null;
  let minDiff = Infinity;

  for (const eq of eqRecords) {
    if (mag !== null && Math.abs(eq.magnitude - mag) < 0.05) {
      const eqTime = new Date(eq.eventTime || eq.createdAt).getTime();
      const diff = Math.abs(aTime - eqTime);
      if (diff < minDiff) {
        minDiff = diff;
        bestEq = eq;
      }
    }
  }

  const descParen = alert.description?.match(/\(([^)]+)\)/);
  const fallbackLoc = descParen ? descParen[1] : "Sekitar Pangandaran";

  return {
    location: bestEq?.location || fallbackLoc,
    shakemap: bestEq?.shakemap || null,
  };
}

// transform hasil entri prisma alert ke tipe AlertRecord dengan label bahasa indonesia
export function mapAlertToRecord(
  alert: Prisma.AlertGetPayload<{
    include: {
      reviewer: {
        select: {
          id: true;
          name: true;
          email: true;
        };
      };
    };
  }> & {
    reviewer?: {
      id: string;
      name: string;
      email: string;
      userRoles?: {
        role: {
          name: string;
        };
      }[];
    } | null;
  },
  eqMeta?: { location?: string | null; shakemap?: string | null } | null
): AlertRecord {
  return {
    id: alert.id,
    level: alert.level,
    source: alert.source,
    description: alert.description,
    location: eqMeta?.location ?? null,
    shakemap: eqMeta?.shakemap ?? null,
    reviewStatus:
      REVIEW_STATUS_TO_LABEL[alert.reviewStatus] ?? "Belum Diverifikasi",
    reviewedBy: alert.reviewedBy,
    reviewedAt: alert.reviewedAt,
    reviewer: alert.reviewer
      ? {
          id: alert.reviewer.id,
          name: alert.reviewer.name,
          email: alert.reviewer.email,
          roles: alert.reviewer.userRoles?.map((ur) => ur.role.name) ?? [],
        }
      : null,
    eventTime: alert.eventTime,
    referenceMagnitude: alert.referenceMagnitude,
    episodeStartedAt: alert.episodeStartedAt,
    episodeEventCount: alert.episodeEventCount,
    episodeMaxMagnitude: alert.episodeMaxMagnitude,
    createdAt: alert.createdAt,
    updatedAt: alert.updatedAt,
  };
}

/** Kolom rentetan gempa pada tabel alerts (ADR-046). */
export interface AlertSequenceColumns {
  eventTime: Date;
  referenceMagnitude: number | null;
  episodeStartedAt: Date;
  episodeEventCount: number;
  episodeMaxMagnitude: number;
}

export class AlertRepository {
  // ambil daftar alert terfilter dengan pagination dan data reviewer (hanya alert kejadian nyata yang butuh verifikasi)
  static async findFiltered(params: AlertFilterParams): Promise<AlertRecord[]> {
    const where: Prisma.AlertWhereInput = {
      NOT: [
        {
          description: {
            contains: "Tidak terdapat peringatan resmi",
          },
        },
        {
          description: {
            contains: "Kondisi lingkungan normal",
          },
        },
        {
          source: {
            contains: "simulasi",
            mode: "insensitive",
          },
        },
        {
          description: {
            contains: "simulasi",
            mode: "insensitive",
          },
        },
      ],
    };

    if (params.severity) {
      where.level = params.severity;
    }

    if (params.reviewStatus) {
      where.reviewStatus = params.reviewStatus;
    }

    if (params.startDate || params.endDate) {
      where.createdAt = {};
      if (params.startDate) {
        where.createdAt.gte = params.startDate;
      }
      if (params.endDate) {
        where.createdAt.lte = params.endDate;
      }
    }

    const [alerts, eqRecords] = await Promise.all([
      prisma.alert.findMany({
        where,
        include: {
          reviewer: {
            select: {
              id: true,
              name: true,
              email: true,
              userRoles: {
                select: {
                  role: {
                    select: {
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: params.skip,
        take: params.take,
      }),
      prisma.earthquakeRecord.findMany({
        take: 100,
        orderBy: { eventTime: "desc" },
      }),
    ]);

    return alerts.map((a) =>
      mapAlertToRecord(a, matchAlertToEarthquake(a, eqRecords))
    );
  }

  // hitung total data alert yang cocok dengan filter untuk metadata pagination
  static async countFiltered(
    params: Omit<AlertFilterParams, "skip" | "take">
  ): Promise<number> {
    const where: Prisma.AlertWhereInput = {
      NOT: [
        {
          description: {
            contains: "Tidak terdapat peringatan resmi",
          },
        },
        {
          description: {
            contains: "Kondisi lingkungan normal",
          },
        },
        {
          source: {
            contains: "simulasi",
            mode: "insensitive",
          },
        },
        {
          description: {
            contains: "simulasi",
            mode: "insensitive",
          },
        },
      ],
    };

    if (params.severity) {
      where.level = params.severity;
    }

    if (params.reviewStatus) {
      where.reviewStatus = params.reviewStatus;
    }

    if (params.startDate || params.endDate) {
      where.createdAt = {};
      if (params.startDate) {
        where.createdAt.gte = params.startDate;
      }
      if (params.endDate) {
        where.createdAt.lte = params.endDate;
      }
    }

    return prisma.alert.count({ where });
  }

  // cari alert berdasarkan id beserta data reviewer
  static async findById(id: string): Promise<AlertRecord | null> {
    const [alert, eqRecords] = await Promise.all([
      prisma.alert.findUnique({
        where: { id },
        include: {
          reviewer: {
            select: {
              id: true,
              name: true,
              email: true,
              userRoles: {
                select: {
                  role: {
                    select: {
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.earthquakeRecord.findMany({
        take: 100,
        orderBy: { eventTime: "desc" },
      }),
    ]);

    if (!alert) return null;
    return mapAlertToRecord(alert, matchAlertToEarthquake(alert, eqRecords));
  }

  // ambil rekaman alert terbaru
  static async findLatest(): Promise<AlertRecord | null> {
    const latest = await prisma.alert.findFirst({ orderBy: { createdAt: "desc" } });
    return latest
      ? { ...mapAlertToRecord({ ...latest, reviewer: null }), sidExternalId: latest.sidExternalId }
      : null;
  }

  // ambil rekaman alert yang dibuat atau diperpanjang sejak waktu tertentu
  static async findUpdatedSince(since: Date): Promise<AlertRecord[]> {
    const alerts = await prisma.alert.findMany({ where: { updatedAt: { gte: since } } });
    return alerts.map((alert) => ({
      ...mapAlertToRecord({ ...alert, reviewer: null }),
      sidExternalId: alert.sidExternalId,
    }));
  }

  // simpan alert baru beserta kolom rentetan gempa bila ada
  static async create(data: {
    level: AlertLevel;
    source: string;
    description: string | undefined;
    sequence?: AlertSequenceColumns;
    eventTime?: Date;
    sidExternalId?: string;
  }) {
    return prisma.alert.create({
      data: {
        level: data.level,
        source: data.source,
        description: data.description,
        eventTime: data.eventTime,
        sidExternalId: data.sidExternalId,
        ...data.sequence,
      },
    });
  }

  // perpanjang alert yang berlaku dengan kejadian terbaru dalam rentetan yang sama
  static async extendSequence(
    id: string,
    description: string,
    sequence: AlertSequenceColumns
  ): Promise<void> {
    await prisma.alert.update({
      where: { id },
      data: { description, ...sequence },
    });
  }

  // perbarui status tinjauan alert dan catatan audit (reviewedBy, reviewedAt)
  static async updateReview(
    id: string,
    reviewStatus: AlertReviewStatus,
    reviewedBy: string,
    reviewedAt: Date
  ): Promise<AlertRecord> {
    const [updated, eqRecords] = await Promise.all([
      prisma.alert.update({
        where: { id },
        data: {
          reviewStatus,
          reviewedBy,
          reviewedAt,
        },
        include: {
          reviewer: {
            select: {
              id: true,
              name: true,
              email: true,
              userRoles: {
                select: {
                  role: {
                    select: {
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.earthquakeRecord.findMany({
        take: 100,
        orderBy: { eventTime: "desc" },
      }),
    ]);

    return mapAlertToRecord(updated, matchAlertToEarthquake(updated, eqRecords));
  }
}
