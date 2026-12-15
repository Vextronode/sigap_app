import "dotenv/config";
import { setDefaultResultOrder } from "node:dns";
import { validateEnv } from "./config/env.js";
import { parseIntEnv } from "./config/runtimeOptions.js";

// DEPLOY-01 (FR-A8): validasi env sebelum modul yang membaca env di top-level
// dimuat. Import statis ESM di-hoist, jadi modul runtime di-import dinamis di bawah.
validateEnv();

setDefaultResultOrder("ipv4first");

const { default: app } = await import("./app.js");
const { startAlertScheduler } = await import("./scheduler/alert.scheduler.js");
const { configureSchedulerStatus } = await import("./scheduler/schedulerStatus.js");
const { closeDatabase } = await import("./config/prisma.js");
const { NotificationService } = await import("./services/notification.service.js");

const PORT = process.env.PORT ?? 3000;
const SHUTDOWN_TIMEOUT_MS = parseIntEnv("SHUTDOWN_TIMEOUT_MS", process.env.SHUTDOWN_TIMEOUT_MS, 10_000);

const server = app.listen(PORT, () => {
  console.log(`SIGAP backend running on port ${PORT}`);
});

// A3: salinan daftar subscriber untuk push saat database gagal (Rules_Alerts 7.2).
void NotificationService.preloadSubscriptions();

// DEPLOY-01 (FR-A6): konfigurasi scheduler dari env; minimum interval 15 detik.
const schedulerEnabled = process.env.ENABLE_LOCAL_SCHEDULER === "true";
const schedulerIntervalMs = parseIntEnv(
  "ALERT_SCHEDULER_INTERVAL_MS",
  process.env.ALERT_SCHEDULER_INTERVAL_MS,
  60_000,
  15_000
);
const heartbeatUrl = process.env.SCHEDULER_HEARTBEAT_URL?.trim() || undefined;

console.log(
  `[AlertScheduler] enabled=${schedulerEnabled} intervalMs=${schedulerIntervalMs} heartbeat=${heartbeatUrl ? "on" : "off"}`
);

// TK-04: status scheduler tercatat juga saat siklus dipicu cron eksternal; interval
// dipakai sebagai acuan batas terlambat.
configureSchedulerStatus({ enabled: schedulerEnabled, intervalMs: schedulerIntervalMs });

if (process.env.NODE_ENV === "production" && schedulerEnabled && !heartbeatUrl) {
  console.warn(
    "[AlertScheduler] SCHEDULER_HEARTBEAT_URL belum diisi. Kegagalan scheduler tidak terpantau dari luar server."
  );
}

let stopScheduler: () => Promise<void> = async () => {};

if (schedulerEnabled) {
  stopScheduler = startAlertScheduler({ intervalMs: schedulerIntervalMs, heartbeatUrl });
} else {
  console.log(
    "[AlertScheduler] Scheduler di dalam proses tidak aktif (ENABLE_LOCAL_SCHEDULER bukan \"true\"). Siklus hanya berjalan lewat pemicu manual POST /api/public/internal/run-scheduler."
  );
}

/**
 * DEPLOY-01 (FR-A5): Graceful shutdown untuk container yang berumur panjang.
 * Urutan: hentikan scheduler → berhenti menerima koneksi baru dan tunggu request
 * yang berjalan → tutup DB → exit. Dibatasi SHUTDOWN_TIMEOUT_MS; hanya jalan sekali.
 */
let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Shutdown] signal diterima (${signal})`);

  const forceExit = setTimeout(() => {
    console.error(`[Shutdown] Melewati batas ${SHUTDOWN_TIMEOUT_MS} ms, keluar paksa.`);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    await stopScheduler();

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    console.log("[Shutdown] HTTP server ditutup.");

    await closeDatabase();
    console.log("[Shutdown] Koneksi DB ditutup.");
  } catch (error) {
    console.error("[Shutdown] Gagal saat shutdown:", error instanceof Error ? error.message : error);
    process.exit(1);
  }

  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
