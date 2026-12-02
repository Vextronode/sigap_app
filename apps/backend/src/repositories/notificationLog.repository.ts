import { prisma } from "../config/prisma.js";

export class NotificationLogRepository {
  // level dan waktu notifikasi yang terakhir tercatat, atau null bila belum pernah ada;
  // log dengan triggeredBy `excludeTriggeredBy` dilewati
  static async findLatest(excludeTriggeredBy?: string) {
    const latest = await prisma.notificationLog.findFirst({
      where: excludeTriggeredBy ? { triggeredBy: { not: excludeTriggeredBy } } : undefined,
      orderBy: { createdAt: "desc" },
      select: { level: true, createdAt: true },
    });
    return latest ? { level: latest.level, sentAt: latest.createdAt } : null;
  }
}
