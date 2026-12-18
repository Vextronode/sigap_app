import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

type State = {
  latest: Record<string, unknown> | null;
  dbDown: boolean;
  bmkgUp: boolean;
  quake: Record<string, unknown> | null;
  /** Daftar gempa untuk skenario rentetan; bila kosong memakai `quake`. */
  quakes: Record<string, unknown>[] | null;
  quakeThrows: boolean;
  saved: Record<string, unknown>[];
  extended: number;
  pushLogs: number;
  /** Jumlah subscription tiruan; 0 berarti webpush tidak dipanggil. */
  subscribers: number;
  /** Notifikasi yang dikirim ke webpush beserta opsi TTL dan urgency. */
  sent: { payload: Record<string, unknown>; options: Record<string, unknown> }[];
  /** Isi notification_logs yang dicatat. */
  logs: Record<string, unknown>[];
  /** Log notifikasi terakhir di database sebelum siklus. */
  lastLog: { level: string; createdAt: Date } | null;
  /** Rekaman alerts yang diperbarui dalam 24 jam terakhir (findMany). */
  recent: Record<string, unknown>[];
};

const initialState = (): State => ({
  latest: null,
  dbDown: false,
  bmkgUp: true,
  quake: null,
  quakes: null,
  quakeThrows: false,
  saved: [],
  extended: 0,
  pushLogs: 0,
  subscribers: 0,
  sent: [],
  logs: [],
  lastLog: null,
  recent: [],
});

let state = initialState();

const whenDbUp = <T>(value: () => T) => {
  if (state.dbDown) throw new Error("db down");
  return value();
};

const src = (path: string) => new URL(`../src/${path}`, import.meta.url).href;

const LAST_FEED_SUCCESS_AT = "2026-11-12T03:00:00.000Z";

mock.module(src("config/prisma.ts"), {
  namedExports: {
    prisma: {
      alert: {
        findFirst: async () => whenDbUp(() => state.latest),
        findMany: async () => whenDbUp(() => state.recent),
        create: async ({ data }: { data: Record<string, unknown> }) =>
          whenDbUp(() => {
            state.saved.push(data);
            state.latest = record({ id: `n${state.saved.length}`, ...data });
            return state.latest;
          }),
        update: async ({ data }: { data: Record<string, unknown> }) =>
          whenDbUp(() => {
            state.extended++;
            state.latest = { ...state.latest, ...data };
            return state.latest;
          }),
      },
      pushSubscription: {
        findMany: async () =>
          whenDbUp(() =>
            Array.from({ length: state.subscribers }, (_, index) => ({
              endpoint: `https://push.example/${index}`,
              p256dh: "p",
              auth: "a",
            }))
          ),
      },
      notificationLog: {
        create: async ({ data }: { data: Record<string, unknown> }) =>
          whenDbUp(() => {
            state.pushLogs++;
            state.logs.push(data);
            return {};
          }),
        findFirst: async () => whenDbUp(() => state.lastLog),
      },
    },
  },
});
mock.module(src("services/earthquake.service.ts"), {
  namedExports: {
    EarthquakeService: {
      getPangandaran: async () => {
        if (state.quakeThrows) throw new Error("gagal");
        return state.quake;
      },
      getActiveEvents: async () => {
        if (state.quakeThrows) throw new Error("gagal");
        const events = state.quakes ?? (state.quake ? [state.quake] : []);
        return events.filter(
          (event) => Date.now() - new Date(String(event.updatedAt)).getTime() <= 24 * 3_600_000
        );
      },
      isLiveDataAvailable: async () => state.bmkgUp,
      getLastFeedSuccessAt: () => LAST_FEED_SUCCESS_AT,
    },
  },
});
mock.module(src("config/webPush.ts"), {
  namedExports: {
    webpush: {
      sendNotification: async (_subscription: unknown, body: string, options: Record<string, unknown>) => {
        state.sent.push({ payload: JSON.parse(body), options });
      },
    },
    VAPID_PUBLIC_KEY: "",
  },
});

const { AlertService } = await import("../src/services/alert.service.js");
const { BmkgService } = await import("../src/services/bmkg.service.js");
const { NotificationService } = await import("../src/services/notification.service.js");
const { runAlertCheck, resetAlertMemory, resetSidActiveRestored, CycleInProgressError } = await import(
  "../src/scheduler/alert.scheduler.js"
);
const { AlertController } = await import("../src/controllers/alert.controller.js");
const { decideAlertAction } = await import("../src/services/alertSequence.service.js");
const { SidIntegrationService } = await import("../src/services/sidIntegration.service.js");
const schedulerStatus = await import("../src/scheduler/schedulerStatus.js");

// Skenario memakai scheduler internal aktif yang baru dimulai (MEMULAI).
schedulerStatus.configureSchedulerStatus({ enabled: true, intervalMs: 60_000 });
const { parseFeltAreas } = await import("../src/utils/bmkgEarthquake.util.js");

const OFFICIAL = "BMKG InaTEWS";
const ESTIMATE = "BMKG (estimasi dari data gempa)";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    level: "YELLOW",
    source: "BMKG",
    description: "d",
    reviewStatus: "BELUM_DITINJAU",
    reviewedBy: null,
    reviewedAt: null,
    reviewer: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

const quake = (ageHours: number, tsunamiPotential: string | null = null, felt = "", magnitude = 6) => ({
  magnitude,
  location: "Laut",
  depth: "10 km",
  coordinates: { latitude: 0, longitude: 0 },
  distanceToVillage: 50,
  felt,
  feltAreas: parseFeltAreas(felt),
  potential: "",
  tsunamiPotential,
  shakemap: "",
  updatedAt: hoursAgo(ageHours).toISOString(),
});

/**
 * Mengosongkan cache alert 60 detik, lalu memasang kondisi skenario. Memori
 * scheduler dan notifikasi ikut dikosongkan kecuali `keepMemory`.
 */
const arrange = async (next: Partial<State>, { keepMemory = false } = {}) => {
  state = initialState();
  await AlertService.saveAlert("YELLOW" as never, "reset-cache");
  schedulerStatus.resetSchedulerStatus();
  if (!keepMemory) {
    resetAlertMemory();
    NotificationService.resetLastSent();
    NotificationService.resetSubscriptionCache();
  }
  state = { ...initialState(), ...next };
};

const currentLevel = async () => (await AlertService.getCurrentAlert())?.level;

const originalStatus = process.env.BMKG_TSUNAMI_STATUS;

beforeEach(() => {
  delete process.env.BMKG_TSUNAMI_STATUS;
});

afterEach(() => {
  if (originalStatus === undefined) delete process.env.BMKG_TSUNAMI_STATUS;
  else process.env.BMKG_TSUNAMI_STATUS = originalStatus;
});

test("estimasi tsunami mengikuti masa aktif gempa 24 jam", async () => {
  await arrange({ quake: quake(1, "BERPOTENSI") });
  assert.equal((await BmkgService.getTsunamiStatus()).status, "WASPADA");

  await arrange({ quake: quake(25, "BERPOTENSI") });
  assert.equal((await BmkgService.getTsunamiStatus()).status, "NORMAL");

  await arrange({ quake: null });
  assert.equal((await BmkgService.getTsunamiStatus()).status, "NORMAL");
});

test("status review tidak mengubah level alert (ADR-041)", async () => {
  await arrange({ latest: record({ reviewStatus: "DITOLAK" }) });
  assert.equal(await currentLevel(), "YELLOW");

  await arrange({ latest: record({ reviewStatus: "DITOLAK", createdAt: hoursAgo(25) }) });
  assert.equal(await currentLevel(), "GREEN");

  await arrange({ latest: record({ reviewStatus: "DIKONFIRMASI", createdAt: hoursAgo(25) }) });
  assert.equal(await currentLevel(), "GREEN");
});

test("siklus scheduler tidak menyimpan ulang alert yang Ditolak", async () => {
  await arrange({ quake: quake(1), latest: record({ createdAt: hoursAgo(30), description: "lama" }) });
  const first = await runAlertCheck();
  assert.equal(first.saved, true);

  const pushLogs = state.pushLogs;
  const savedAlert = state.latest;
  await arrange({
    quake: quake(1),
    pushLogs,
    latest: { ...savedAlert, reviewStatus: "DITOLAK" },
  });
  const second = await runAlertCheck();
  assert.equal(second.saved, false);
  assert.equal(state.pushLogs, pushLogs);
});

test("estimasi tsunami lewat 24 jam tidak memicu alert baru", async () => {
  await arrange({
    quake: quake(25, "BERPOTENSI"),
    latest: record({ createdAt: hoursAgo(25), source: ESTIMATE }),
  });
  const result = await runAlertCheck();
  assert.equal(result.level, "GREEN");
  assert.equal(state.saved.length, 0);
  assert.equal(state.pushLogs, 0);
});

test("UNKNOWN saat database dan BMKG gagal (ADR-037)", async () => {
  await arrange({ dbDown: true, bmkgUp: false });
  assert.equal(await currentLevel(), "UNKNOWN");
  assert.equal(await NotificationService.getLatestPayload(), null);
});

test("database gagal dengan BMKG hidup memakai evaluasi langsung", async () => {
  await arrange({ dbDown: true, quake: quake(1) });
  assert.equal(await currentLevel(), "YELLOW");

  await arrange({ dbDown: true, quakeThrows: true });
  assert.equal(await currentLevel(), "UNKNOWN");
});

test("tabel alerts kosong mengikuti ketersediaan BMKG", async () => {
  await arrange({ bmkgUp: false });
  assert.equal(await currentLevel(), "UNKNOWN");

  await arrange({ bmkgUp: true });
  assert.equal(await currentLevel(), "GREEN");
});

test("BMKG mati dengan database hidup (ADR-043)", async () => {
  await arrange({ bmkgUp: false, latest: record({ createdAt: hoursAgo(30) }) });
  assert.equal(await currentLevel(), "UNKNOWN");

  await arrange({ bmkgUp: true, latest: record({ createdAt: hoursAgo(30) }) });
  assert.equal(await currentLevel(), "GREEN");

  await arrange({ bmkgUp: false, latest: record({ createdAt: hoursAgo(1) }) });
  assert.equal(await currentLevel(), "YELLOW");

  await arrange({ bmkgUp: false, latest: record({ level: "GREEN", createdAt: hoursAgo(1) }) });
  assert.equal(await currentLevel(), "UNKNOWN");

  process.env.BMKG_TSUNAMI_STATUS = "AWAS";
  await arrange({
    bmkgUp: false,
    latest: record({ level: "RED", source: OFFICIAL, createdAt: hoursAgo(2) }),
  });
  assert.equal(await currentLevel(), "RED");
});

test("siklus scheduler saat BMKG mati tidak menyimpan dan tidak mengirim push", async () => {
  await arrange({ bmkgUp: false, latest: record({ createdAt: hoursAgo(30) }) });
  const result = await runAlertCheck();
  assert.equal(result.saved, false);
  assert.equal(state.pushLogs, 0);
});

test("status tsunami resmi mengikuti BMKG_TSUNAMI_STATUS (ADR-045)", async (t) => {
  const redRecord = (ageHours: number, description: string) =>
    record({ level: "RED", source: OFFICIAL, description, createdAt: hoursAgo(ageHours) });

  // Deskripsi alert status resmi yang disimpan scheduler.
  const awas = "BMKG menetapkan status AWAS tsunami untuk wilayah Pangandaran.";

  await t.test("terisi, rekaman 30 jam tetap RED", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "AWAS";
    await arrange({ latest: redRecord(30, awas) });
    assert.equal(await currentLevel(), "RED");
  });

  await t.test("terisi, rekaman 1 jam tidak diterbitkan ulang", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "AWAS";
    await arrange({ latest: redRecord(1, awas) });
    assert.equal((await runAlertCheck()).saved, false);
    assert.equal(state.pushLogs, 0);
  });

  await t.test("terisi, rekaman 25 jam terbit ulang sebagai pengingat", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "AWAS";
    await arrange({ latest: redRecord(25, awas) });
    assert.equal((await runAlertCheck()).saved, true);
    assert.equal(state.pushLogs, 1);
    assert.equal(await currentLevel(), "RED");
  });

  await t.test("dikosongkan, level langsung turun", async () => {
    await arrange({ latest: redRecord(1, awas) });
    assert.equal(await currentLevel(), "GREEN");
  });

  await t.test("diisi NORMAL, level langsung turun", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "NORMAL";
    await arrange({ latest: redRecord(1, awas) });
    assert.equal(await currentLevel(), "GREEN");
  });

  await t.test("AWAS turun ke SIAGA menerbitkan alert baru", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "SIAGA";
    await arrange({ latest: redRecord(1, awas) });
    assert.equal((await runAlertCheck()).level, "ORANGE");
    assert.equal(await currentLevel(), "ORANGE");
  });
});

test("alert gempa berakhir setelah 24 jam tanpa status tsunami", async () => {
  await arrange({ latest: record({ createdAt: hoursAgo(1) }) });
  assert.equal(await currentLevel(), "YELLOW");

  await arrange({ latest: record({ createdAt: hoursAgo(25) }) });
  assert.equal(await currentLevel(), "GREEN");
});

test("tabel kosong: alert pertama tersimpan, siklus berikutnya duplikat", async () => {
  await arrange({ quake: quake(1) });
  assert.equal((await runAlertCheck()).saved, true);
  assert.equal((await runAlertCheck()).saved, false);
  assert.equal(state.saved.length, 1);
});

test("controller membalas UNKNOWN saat service gagal", async (t) => {
  t.mock.method(AlertService, "getCurrentAlert", async () => {
    throw new Error("gagal");
  });
  let body: { data: { level: string } } | undefined;
  const res = {
    status() {
      return this;
    },
    json(payload: { data: { level: string } }) {
      body = payload;
      return this;
    },
  };
  await AlertController.getLatest({} as never, res as never);
  assert.equal(body?.data.level, "UNKNOWN");
});

// Rentetan gempa (ADR-046)
const FELT = "III Pangandaran";

/** Siklus berikutnya dengan alert terakhir dan hitungan push dari siklus sebelumnya. */
const nextCycle = async (quakes: Record<string, unknown>[], next: Partial<State> = {}) => {
  await arrange(
    { latest: state.latest, pushLogs: state.pushLogs, quakes, subscribers: state.subscribers, ...next },
    { keepMemory: true }
  );
  return runAlertCheck();
};

test("rentetan: gempa susulan dengan level sama memperpanjang alert tanpa push", async () => {
  const main = quake(3, null, FELT, 5.6);
  const aftershock = quake(1, null, FELT, 4.0);

  await arrange({ quakes: [main] });
  assert.equal((await runAlertCheck()).saved, true);
  assert.equal(state.pushLogs, 1);
  assert.equal(state.latest?.referenceMagnitude, 5.6);

  const result = await nextCycle([main, aftershock]);
  assert.equal(result.saved, false);
  assert.equal(result.extended, true);
  assert.equal(state.pushLogs, 1);
  assert.equal(state.latest?.episodeEventCount, 2);
  assert.equal(
    (state.latest?.eventTime as Date).getTime(),
    new Date(aftershock.updatedAt).getTime()
  );
  assert.match(String(state.latest?.description), /M5\.6/);

  const unchanged = await nextCycle([main, aftershock]);
  assert.equal(unchanged.saved, false);
  assert.equal(unchanged.extended, undefined);
  assert.equal(state.extended, 0);
});

test("rentetan: magnitudo +1,0 dari push terakhir menerbitkan alert dan push baru", async () => {
  const first = quake(3, null, FELT, 4.0);
  const larger = quake(2, null, FELT, 5.1);
  const smaller = quake(1, null, FELT, 5.5);

  await arrange({ quakes: [first] });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);

  const second = await nextCycle([first, larger]);
  assert.equal(second.saved, true);
  assert.equal(state.pushLogs, 2);
  assert.equal(state.latest?.referenceMagnitude, 5.1);

  const third = await nextCycle([first, larger, smaller]);
  assert.equal(third.saved, false);
  assert.equal(third.extended, true);
  assert.equal(state.pushLogs, 2);
});

test("rentetan: level naik selalu menerbitkan alert dan push", async () => {
  const unfelt = quake(2, null, "", 5.0);
  await arrange({ quakes: [unfelt] });
  await runAlertCheck();
  assert.equal(state.latest?.level, "YELLOW");

  const result = await nextCycle([unfelt, quake(1, null, FELT, 4.2)]);
  assert.equal(result.level, "ORANGE");
  assert.equal(result.saved, true);
  assert.equal(state.pushLogs, 2);
});

test("rentetan: penurunan level saat gempa penentu berakhir tanpa push", async () => {
  await arrange({
    latest: record({
      level: "ORANGE",
      eventTime: hoursAgo(24.1),
      referenceMagnitude: 5.6,
      episodeStartedAt: hoursAgo(24.1),
      episodeEventCount: 2,
      episodeMaxMagnitude: 5.6,
      createdAt: hoursAgo(24.1),
    }),
    quakes: [quake(20, null, "", 4.0)],
  });
  const result = await runAlertCheck();
  assert.equal(result.level, "YELLOW");
  assert.equal(result.saved, true);
  assert.equal(state.pushLogs, 0);
  assert.equal(state.latest?.referenceMagnitude, 5.6);
});

test("rentetan: gempa baru setelah alert lama berakhir lama menerbitkan push", async () => {
  await arrange({
    latest: record({
      level: "ORANGE",
      eventTime: hoursAgo(50),
      referenceMagnitude: 5.6,
      episodeStartedAt: hoursAgo(50),
      createdAt: hoursAgo(50),
    }),
    quakes: [quake(2, null, "", 4.0)],
  });
  const result = await runAlertCheck();
  assert.equal(result.saved, true);
  assert.equal(state.pushLogs, 1);
});

test("rentetan: masa aktif alert gempa dihitung dari waktu kejadian", async () => {
  await arrange({
    latest: record({ level: "ORANGE", eventTime: hoursAgo(25), createdAt: hoursAgo(1) }),
  });
  assert.equal(await currentLevel(), "GREEN");

  const eventTime = hoursAgo(20);
  await arrange({
    latest: record({ level: "ORANGE", eventTime, createdAt: hoursAgo(1) }),
  });
  const current = await AlertService.getCurrentAlert();
  assert.equal(current?.level, "ORANGE");
  assert.equal(current?.activeUntil?.getTime(), eventTime.getTime() + 24 * 3_600_000);
});

test("rentetan: BMKG menambah wilayah Dirasakan pada gempa yang sama tanpa push ulang", async () => {
  const event = quake(2, null, FELT, 5.4);
  await arrange({ quakes: [event] });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);

  const revised = { ...event, felt: `${FELT}, II Ciamis, II Banjar`, feltAreas: parseFeltAreas(`${FELT}, II Ciamis, II Banjar`) };
  const result = await nextCycle([revised]);
  // Deskripsi tidak memuat wilayah Dirasakan, sehingga revisi ini tidak mengubah alert.
  assert.equal(result.saved, false);
  assert.notEqual(result.extended, true);
  assert.equal(state.pushLogs, 1);
  assert.equal(state.latest?.description, "Gempa M5.4 dirasakan di sekitar Desa Cibenda.");
});

test("rentetan: revisi magnitudo BMKG pada gempa yang sama tanpa push ulang", async () => {
  const event = quake(2, null, FELT, 5.4);
  await arrange({ quakes: [event] });
  await runAlertCheck();

  const result = await nextCycle([{ ...event, magnitude: 5.6 }]);
  assert.equal(result.saved, false);
  assert.equal(result.extended, true);
  assert.equal(state.pushLogs, 1);
  assert.equal(state.latest?.episodeMaxMagnitude, 5.6);
});

test("estimasi tsunami: revisi magnitudo pada gempa asal yang sama tanpa push ulang", async () => {
  const event = quake(2, "BERPOTENSI", "", 6.0);
  await arrange({ quakes: [event] });
  const first = await runAlertCheck();
  assert.equal(first.source, ESTIMATE);
  assert.equal(state.pushLogs, 1);
  assert.equal((state.latest?.eventTime as Date).getTime(), new Date(event.updatedAt).getTime());

  const second = await nextCycle([{ ...event, magnitude: 6.2 }]);
  assert.equal(second.source, ESTIMATE);
  assert.equal(second.saved, false);
  assert.equal(state.pushLogs, 1);
});

test("estimasi tsunami: alert estimasi tidak diperpanjang sebagai rentetan gempa", async () => {
  await arrange({
    latest: record({ level: "YELLOW", source: ESTIMATE, eventTime: hoursAgo(2), createdAt: hoursAgo(2) }),
    quakes: [quake(1, null, "", 5.0)],
  });
  const result = await runAlertCheck();
  assert.equal(result.saved, true);
  assert.equal(state.extended, 0);
  assert.equal(state.latest?.source, "BMKG");
  assert.equal(state.pushLogs, 0);
});

test("status tsunami UNKNOWN saat data gempa BMKG gagal dan status resmi kosong (TK-03)", async () => {
  await arrange({ bmkgUp: false, quake: quake(1, "BERPOTENSI") });
  const status = await BmkgService.getTsunamiStatus();
  assert.equal(status.status, "UNKNOWN");
  assert.equal(status.updatedAt, LAST_FEED_SUCCESS_AT);
});

test("status tsunami resmi tetap berlaku saat data gempa BMKG gagal (TK-03)", async () => {
  process.env.BMKG_TSUNAMI_STATUS = "AWAS";
  await arrange({ bmkgUp: false });
  const status = await BmkgService.getTsunamiStatus();
  assert.equal(status.status, "AWAS");
  assert.equal(status.source, OFFICIAL);
  assert.notEqual(status.updatedAt, null);
});

test("waktu status tsunami mengikuti data sumber, bukan waktu request (TK-03)", async () => {
  await arrange({ bmkgUp: true, quake: null });
  assert.equal((await BmkgService.getTsunamiStatus()).updatedAt, LAST_FEED_SUCCESS_AT);

  const event = quake(1, "BERPOTENSI");
  await arrange({ bmkgUp: true, quake: event });
  assert.equal((await BmkgService.getTsunamiStatus()).updatedAt, event.updatedAt);
});

test("status tsunami UNKNOWN tidak menaikkan level dan tidak disimpan", async () => {
  await arrange({ bmkgUp: false, quake: null });
  const result = await runAlertCheck();
  assert.equal(result.level, "GREEN");
  assert.equal(state.saved.length, 0);
});

test("status scheduler mengikuti siklus (TK-04)", async () => {
  await arrange({ quake: null });
  const minute = 60_000;
  const start = Date.now();
  assert.equal(schedulerStatus.getSchedulerStatus(start).state, "MEMULAI");
  assert.equal(schedulerStatus.getSchedulerStatus(start + 4 * minute).state, "TERLAMBAT");

  const result = await runAlertCheck();
  assert.equal(result.ok, true);
  const now = Date.now();
  assert.equal(schedulerStatus.getSchedulerStatus(now).state, "AKTIF");
  assert.equal(schedulerStatus.getSchedulerStatus(now + 2 * minute).state, "AKTIF");
  assert.equal(schedulerStatus.getSchedulerStatus(now + 4 * minute).state, "TERLAMBAT");
});

test("siklus gagal menyimpan alert ditandai GAGAL (TK-04)", async () => {
  await arrange({ quake: quake(1), dbDown: true });
  const result = await runAlertCheck();
  assert.equal(result.ok, false);
  assert.equal(schedulerStatus.getSchedulerStatus().state, "GAGAL");
});

test("scheduler tidak sehat: banner dihitung langsung dari BMKG (TK-04)", async () => {
  await arrange({ quake: quake(1, null, FELT), latest: record({ level: "YELLOW", createdAt: hoursAgo(1) }) });
  assert.equal(await currentLevel(), "YELLOW");

  await arrange({ quake: quake(1, null, FELT), latest: record({ level: "YELLOW", createdAt: hoursAgo(1) }) });
  schedulerStatus.markCycleFinished(false);
  const current = await AlertService.getCurrentAlert();
  assert.equal(current?.level, "ORANGE");
  assert.equal(current?.id, "live-fallback");
});

test("scheduler tidak sehat dan BMKG gagal: tetap memakai tabel alerts (TK-04)", async () => {
  await arrange({ bmkgUp: false, latest: record({ level: "YELLOW", createdAt: hoursAgo(1) }) });
  schedulerStatus.markCycleFinished(false);
  assert.equal(await currentLevel(), "YELLOW");
});

test("rentetan: selisih magnitudo dibandingkan pada satu desimal", () => {
  const latest = record({
    level: "ORANGE",
    eventTime: hoursAgo(2),
    referenceMagnitude: 4.1,
    episodeStartedAt: hoursAgo(2),
  });
  const action = decideAlertAction(
    {
      level: "ORANGE",
      source: "BMKG",
      description: "d",
      sequence: {
        eventTime: hoursAgo(1).toISOString(),
        levelMaxMagnitude: 5.1,
        startedAt: hoursAgo(2).toISOString(),
        eventCount: 2,
        maxMagnitude: 5.1,
      },
    } as never,
    latest as never
  );
  assert.deepEqual(action, { type: "save", notify: true, referenceMagnitude: 5.1 });
});

const SHAKEMAP = "https://data.bmkg.go.id/DataMKG/TEWS/shakemap.mmi.jpg";

const notifiable = (overrides: Record<string, unknown> = {}) => ({
  id: "a1",
  level: "ORANGE",
  source: "BMKG",
  description: "Gempa M5.6 dirasakan warga di sekitar Desa Cibenda (III Pangandaran).",
  activeUntil: null,
  updatedAt: new Date(),
  ...overrides,
}) as never;

test("notifikasi: judul per jenis ancaman, TTL sisa masa aktif, urgency per level (TK-06)", () => {
  const now = new Date("2026-11-13T03:00:00.000Z");
  const twoHoursLater = new Date(now.getTime() + 2 * 3_600_000);

  const felt = NotificationService.buildNotification(notifiable({ activeUntil: twoHoursLater }), null, now);
  assert.equal(felt.payload.title, "[SIAGA] Gempa M5.6 dirasakan di sekitar Desa Cibenda");
  assert.equal(felt.ttlSeconds, 7200);
  assert.equal(felt.urgency, "high");

  const detected = NotificationService.buildNotification(
    notifiable({
      level: "YELLOW",
      description: "Gempa M4.2 terdeteksi dalam radius pemantauan Desa Cibenda.",
      activeUntil: twoHoursLater,
    }),
    null,
    now
  );
  assert.equal(detected.payload.title, "[WASPADA] Gempa M4.2 terdeteksi di sekitar Desa Cibenda");
  assert.equal(detected.urgency, "normal");

  const official = NotificationService.buildNotification(
    notifiable({ level: "RED", source: OFFICIAL, description: "Status AWAS" }),
    null,
    now
  );
  assert.equal(official.payload.title, "[AWAS] Status tsunami dari BMKG");
  assert.equal(official.ttlSeconds, 24 * 3600);

  const estimate = NotificationService.buildNotification(
    notifiable({ level: "YELLOW", source: ESTIMATE, description: "Estimasi", activeUntil: twoHoursLater }),
    null,
    now
  );
  assert.equal(estimate.payload.title, "[WASPADA] Estimasi potensi tsunami dari data gempa");
  assert.equal(estimate.payload.image, undefined);

  const ending = NotificationService.buildNotification(
    notifiable({ activeUntil: new Date(now.getTime() - 1000) }),
    null,
    now
  );
  assert.equal(ending.ttlSeconds, 60);

  const allClear = NotificationService.buildAllClearNotification(now);
  assert.equal(allClear.payload.title, "[AMAN] Peringatan telah berakhir");
  assert.equal(allClear.payload.alertId, null);
  assert.equal(allClear.payload.requireInteraction, false);
  assert.equal(allClear.ttlSeconds, 24 * 3600);
  assert.equal(allClear.urgency, "normal");
});

test("notifikasi scheduler dibangun dari alert yang baru disimpan (TK-06)", async () => {
  const main = { ...quake(2, null, FELT, 5.6), shakemap: SHAKEMAP };
  await arrange({ quakes: [main], subscribers: 1 });
  await runAlertCheck();

  assert.equal(state.sent.length, 1);
  const [{ payload, options }] = state.sent;
  assert.equal(payload.alertId, "n1");
  assert.equal(payload.title, "[SIAGA] Gempa M5.6 dirasakan di sekitar Desa Cibenda");
  assert.equal(payload.image, SHAKEMAP);
  assert.equal(options.urgency, "high");
  // Gempa terjadi 2 jam lalu: sisa masa aktif sekitar 22 jam.
  const ttl = options.TTL as number;
  assert.ok(ttl > 22 * 3600 - 60 && ttl <= 22 * 3600, `TTL ${ttl}`);
  assert.equal(state.logs[0].alertId, "n1");
});

test("notifikasi: shakemap hanya dari gempa penentu level (TK-06)", async () => {
  const main = { ...quake(3, null, FELT, 5.6), shakemap: SHAKEMAP };
  const aftershock = { ...quake(1, null, "", 4.0), shakemap: "https://example/lain.jpg" };
  await arrange({ quakes: [main, aftershock], subscribers: 1 });
  await runAlertCheck();
  assert.equal(state.sent[0].payload.image, SHAKEMAP);
});

test("database gagal: notifikasi terkirim sekali, lalu alert disimpan ulang tanpa push (TK-06)", async () => {
  const main = quake(3, null, FELT, 5.6);
  const larger = quake(1, null, FELT, 6.6);

  // Daftar subscriber terbaca saat backend mulai, lalu database mati (A3).
  await arrange({ quakes: [main], subscribers: 1 });
  await NotificationService.preloadSubscriptions();
  state.dbDown = true;
  const first = await runAlertCheck();
  assert.equal(first.ok, false);
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].payload.alertId, null);

  const repeated = await nextCycle([main], { dbDown: true, sent: state.sent });
  assert.equal(repeated.ok, false);
  assert.equal(state.sent.length, 1);

  // Aturan +1,0 M tetap berlaku terhadap alert yang belum tersimpan.
  await nextCycle([main, larger], { dbDown: true, sent: state.sent });
  assert.equal(state.sent.length, 2);

  const recovered = await nextCycle([main, larger], { sent: state.sent });
  assert.equal(recovered.saved, true);
  assert.equal(state.sent.length, 2);
  assert.equal(state.saved.length, 1);
  assert.equal(state.latest?.referenceMagnitude, 6.6);

  const after = await nextCycle([main, larger], { sent: state.sent });
  assert.equal(after.saved, false);
  assert.equal(state.sent.length, 2);
});

test("database gagal dan daftar subscriber belum pernah terbaca: push tidak terkirim, siklus tetap berjalan (A3)", async () => {
  await arrange({ dbDown: true, quakes: [quake(3, null, FELT, 5.6)], subscribers: 1 });
  const result = await runAlertCheck();
  assert.equal(result.ok, false);
  assert.equal(result.level, "ORANGE");
  assert.equal(state.sent.length, 0);
});

test("kembali aman dikirim sekali setelah peringatan SIAGA berakhir (TK-06)", async () => {
  await arrange({ quakes: [quake(2, null, FELT, 5.6)], subscribers: 1 });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);

  const ended = await nextCycle([]);
  assert.equal(ended.level, "GREEN");
  assert.equal(state.pushLogs, 2);
  assert.equal(state.sent[0].payload.title, "[AMAN] Peringatan telah berakhir");
  assert.equal(state.sent[0].options.urgency, "normal");
  assert.equal(state.logs[0].level, "GREEN");
  assert.equal(state.logs[0].alertId, null);

  await nextCycle([]);
  assert.equal(state.pushLogs, 2);
});

test("kembali aman tidak dikirim setelah WASPADA saja (TK-06)", async () => {
  await arrange({ quakes: [quake(2, null, "", 5.0)] });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);

  await nextCycle([]);
  assert.equal(state.pushLogs, 1);
});

test("kembali aman menunggu data BMKG terbaca (TK-06)", async () => {
  await arrange({ quakes: [quake(2, null, FELT, 5.6)] });
  await runAlertCheck();

  await nextCycle([], { bmkgUp: false });
  assert.equal(state.pushLogs, 1);

  await nextCycle([]);
  assert.equal(state.pushLogs, 2);
});

test("kembali aman memakai log notifikasi terakhir di database setelah restart (TK-06)", async () => {
  await arrange({ lastLog: { level: "RED", createdAt: hoursAgo(2) } });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);
  assert.equal(state.logs[0].level, "GREEN");

  await arrange({ lastLog: { level: "RED", createdAt: hoursAgo(47) } });
  await runAlertCheck();
  assert.equal(state.pushLogs, 1);

  await arrange({ lastLog: { level: "RED", createdAt: hoursAgo(49) } });
  await runAlertCheck();
  assert.equal(state.pushLogs, 0);

  await arrange({ lastLog: { level: "GREEN", createdAt: hoursAgo(2) } });
  await runAlertCheck();
  assert.equal(state.pushLogs, 0);
});

test("notifikasi dari evaluasi langsung tidak mencatat alertId (TK-06)", async () => {
  await arrange({ quake: quake(1, null, FELT) });
  schedulerStatus.markCycleFinished(false);
  const payload = await NotificationService.getLatestPayload();
  assert.equal(payload?.level, "ORANGE");
  assert.equal(payload?.alertId, null);
});

test("siklus kedua ditolak selama siklus pertama berjalan, lalu dapat berjalan lagi", async () => {
  await arrange({ quakes: [quake(3, null, FELT, 5.6)], subscribers: 1 });

  const first = runAlertCheck();
  await assert.rejects(runAlertCheck(), CycleInProgressError);
  assert.equal((await first).saved, true);

  // Satu alert tersimpan dan satu push terkirim, bukan dua.
  assert.equal(state.saved.length, 1);
  assert.equal(state.sent.length, 1);

  // Setelah selesai, siklus berikutnya kembali diterima.
  await nextCycle([quake(3, null, FELT, 5.6)]);
});

type SidCall = { method: string; url: string; body: Record<string, unknown> | null };

/**
 * Menjalankan skenario dengan integrasi SID aktif. fetch diganti tiruan yang
 * mencatat request dan membalas dengan `status`, sehingga tes tidak menyentuh jaringan.
 */
const withSid = async (status: number, run: (calls: SidCall[]) => Promise<void>) => {
  const originalFetch = globalThis.fetch;
  const calls: SidCall[] = [];
  process.env.SID_INTEGRATION_ENABLED = "true";
  process.env.SID_API_BASE_URL = "https://mock-sid.test/api/integrations/v1";
  process.env.SID_API_TOKEN = "mock-token";
  SidIntegrationService.clearQueueForTest();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? "GET",
      url: String(input),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return new Response(
      JSON.stringify({
        data: {
          external_id: "x",
          status: "active",
          level: "siaga",
          expires_at: new Date().toISOString(),
          received_at: new Date().toISOString(),
        },
      }),
      { status, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.SID_INTEGRATION_ENABLED;
    delete process.env.SID_API_BASE_URL;
    delete process.env.SID_API_TOKEN;
    SidIntegrationService.clearQueueForTest();
  }
};

/** Memberi kesempatan antrean SID (setTimeout 0) memproses item. */
const flushSid = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

const endCalls = (calls: SidCall[]) => calls.filter((call) => call.url.endsWith("/end"));

test("integrasi SID: alur scheduler lengkap (kirim baru, perpanjang, turun level, dan /end saat GREEN)", async () => {
  // SID membalas 503 agar item tetap di antrean (dicoba ulang) dan dapat diperiksa.
  await withSid(503, async () => {
    const main = quake(3, null, FELT, 5.6); // dirasakan -> ORANGE (siaga)
    const aftershock = quake(1, null, FELT, 4.0); // level sama -> extend
    const unfeltAftershock = quake(1, null, "", 4.0); // tidak dirasakan -> YELLOW (waspada, level turun)

    // 1. Alert baru (SIAGA)
    await arrange({ quakes: [main] });
    const firstCheck = await runAlertCheck();
    assert.equal(firstCheck.saved, true);
    assert.equal(firstCheck.level, "ORANGE");

    const sidStatus1 = SidIntegrationService.getStatus();
    assert.equal(sidStatus1.queueSize, 1);
    const firstItem = sidStatus1.items[0];
    assert.equal(firstItem.action, "upsert");
    assert.ok(firstItem.externalId.startsWith("gempa-"));
    const stableExternalId = firstItem.externalId;

    // 2. Perpanjang -> external_id yang sama
    const extendCheck = await nextCycle([main, aftershock]);
    assert.equal(extendCheck.extended, true);
    assert.ok(SidIntegrationService.getActiveExternalIds().includes(stableExternalId));
    const extendItem = SidIntegrationService.getStatus().items.find(
      (i) => i.externalId === stableExternalId
    );
    assert.ok(extendItem);
    assert.equal(extendItem.action, "upsert");

    // 3. Turun level (SIAGA -> WASPADA): gempa utama sudah lewat 24 jam
    const oldMain = quake(25, null, FELT, 5.6);
    const downCheck = await nextCycle([oldMain, unfeltAftershock]);
    assert.equal(downCheck.level, "YELLOW");
    assert.ok(SidIntegrationService.getStatus().items.length > 0);

    // 4. Siklus GREEN dengan data BMKG terbaca -> /end untuk semua alert aktif
    const greenCheck = await nextCycle([]);
    assert.equal(greenCheck.level, "GREEN");
    assert.equal(SidIntegrationService.getActiveExternalIds().length, 0);
    const endItem = SidIntegrationService.getStatus().items.find((i) => i.action === "end");
    assert.ok(endItem, "Harus mengantrekan aksi end ke SID saat siklus kembali GREEN");
  });
});

test("integrasi SID: GREEN tanpa data BMKG tidak mengakhiri alert, dan /end hanya dikirim sekali", async () => {
  await withSid(200, async (calls) => {
    await arrange({ quakes: [quake(3, null, FELT, 5.6)] });
    await runAlertCheck();
    await flushSid();
    assert.equal(SidIntegrationService.getActiveExternalIds().length, 1);

    // Data BMKG gagal diambil: GREEN bukan kondisi aman, /end tidak boleh dikirim
    // karena bersifat final di SID.
    assert.equal((await nextCycle([], { bmkgUp: false })).level, "GREEN");
    await flushSid();
    assert.equal(endCalls(calls).length, 0);
    assert.equal(SidIntegrationService.getActiveExternalIds().length, 1);

    // Aman terkonfirmasi: /end dikirim sekali, siklus GREEN berikutnya tidak mengulang.
    await nextCycle([]);
    await flushSid();
    await nextCycle([]);
    await flushSid();
    assert.equal(endCalls(calls).length, 1);
    assert.equal(SidIntegrationService.getActiveExternalIds().length, 0);
  });
});

test("integrasi SID: perpanjangan menggeser expires_at mengikuti gempa terbaru", async () => {
  await withSid(200, async (calls) => {
    const main = quake(3, null, FELT, 5.6);
    const aftershock = quake(1, null, FELT, 4.0);

    await arrange({ quakes: [main] });
    await runAlertCheck();
    await flushSid();
    await nextCycle([main, aftershock]);
    await flushSid();

    const puts = calls.filter((call) => call.method === "PUT");
    assert.equal(puts.length, 2);
    assert.equal(puts[0].url, puts[1].url);
    const shiftMs =
      new Date(String(puts[1].body?.expires_at)).getTime() -
      new Date(String(puts[0].body?.expires_at)).getTime();
    // Gempa susulan terjadi 2 jam setelah gempa utama.
    assert.ok(Math.abs(shiftMs - 2 * 3_600_000) < 60_000, `pergeseran ${shiftMs} ms`);
  });
});

test("integrasi SID: /end tetap dikirim setelah backend dimulai ulang (status tsunami resmi)", async () => {
  await withSid(200, async (calls) => {
    // Sebelum restart: SIAGA lalu AWAS dari BMKG_TSUNAMI_STATUS, plus rentetan gempa.
    // Restart (mengganti BMKG_TSUNAMI_STATUS ke NORMAL) mengosongkan memori SID.
    const awasTime = hoursAgo(0.5);
    const siagaTime = hoursAgo(1);
    const episodeStart = hoursAgo(3);
    resetSidActiveRestored();
    await arrange({
      recent: [
        record({ id: "t2", level: "RED", source: OFFICIAL, eventTime: awasTime, updatedAt: hoursAgo(0.5) }),
        record({ id: "t1", level: "ORANGE", source: OFFICIAL, eventTime: siagaTime, updatedAt: hoursAgo(1) }),
        record({ id: "g1", level: "ORANGE", source: "BMKG", episodeStartedAt: episodeStart, updatedAt: hoursAgo(2) }),
      ],
    });
    assert.equal(SidIntegrationService.getActiveExternalIds().length, 0);

    assert.equal((await runAlertCheck()).level, "GREEN");
    await flushSid();

    assert.deepEqual(
      endCalls(calls).map((call) => decodeURIComponent(call.url.split("/alerts/")[1])).sort(),
      [
        `gempa-${episodeStart.toISOString()}/end`,
        `tsunami-${awasTime.toISOString()}/end`,
        `tsunami-${siagaTime.toISOString()}/end`,
      ].sort()
    );

    // Daftar dibangun ulang sekali per proses: siklus GREEN berikutnya tidak mengulang /end.
    await nextCycle([], { recent: state.recent });
    await flushSid();
    assert.equal(endCalls(calls).length, 3);
  });
});

test("integrasi SID: database gagal saat membangun ulang daftar aktif, dicoba lagi siklus berikutnya", async () => {
  await withSid(200, async (calls) => {
    const awasTime = hoursAgo(0.5);
    const recent = [record({ level: "RED", source: OFFICIAL, eventTime: awasTime, updatedAt: hoursAgo(0.5) })];
    resetSidActiveRestored();
    await arrange({ recent, dbDown: true });
    assert.equal((await runAlertCheck()).level, "GREEN");
    await flushSid();
    assert.equal(endCalls(calls).length, 0);

    await nextCycle([], { recent, dbDown: false });
    await flushSid();
    assert.equal(endCalls(calls).length, 1);
    assert.ok(decodeURIComponent(endCalls(calls)[0].url).endsWith(`/alerts/tsunami-${awasTime.toISOString()}/end`));
  });
});

const putCalls = (calls: SidCall[]) => calls.filter((call) => call.method === "PUT");

/** Backend dimulai ulang: antrean, daftar aktif SID, dan alert di memori hilang. */
const restartBackend = () => {
  SidIntegrationService.clearQueueForTest();
  resetSidActiveRestored();
  resetAlertMemory();
};

test("integrasi SID: status tsunami resmi dari jalur simpan asli diakhiri setelah backend dimulai ulang", async () => {
  await withSid(200, async (calls) => {
    process.env.BMKG_TSUNAMI_STATUS = "AWAS";
    await arrange({});
    assert.equal((await runAlertCheck()).level, "RED");
    await flushSid();
    const puts = putCalls(calls);
    assert.equal(puts.length, 1);

    // Status diubah ke NORMAL lewat restart; alert tersimpan apa adanya (event_time kosong).
    restartBackend();
    delete process.env.BMKG_TSUNAMI_STATUS;
    assert.equal((await nextCycle([], { recent: [state.latest!] })).level, "GREEN");
    await flushSid();
    assert.deepEqual(endCalls(calls).map((call) => call.url), [`${puts[0].url}/end`]);
  });
});

test("integrasi SID: external_id rentetan tetap saat gempa tertua berakhir, juga setelah restart", async () => {
  await withSid(200, async (calls) => {
    const first = quake(20, null, FELT, 5.6);
    const second = quake(2, null, FELT, 4.5);
    const third = quake(1, null, FELT, 4.2);
    const fourth = quake(0.5, null, FELT, 4.0);

    await arrange({ quakes: [first, second] });
    assert.equal((await runAlertCheck()).saved, true);
    await flushSid();
    // Gempa pertama berakhir: awal rentetan di database bergeser ke gempa kedua.
    assert.equal((await nextCycle([second, third])).extended, true);
    await flushSid();
    assert.equal((await nextCycle([second, third, fourth])).extended, true);
    await flushSid();

    const urls = putCalls(calls).map((call) => call.url);
    assert.equal(urls.length, 3);
    assert.deepEqual(new Set(urls).size, 1, `external_id berubah: ${urls.join(", ")}`);

    restartBackend();
    await nextCycle([], { recent: [state.latest!] });
    await flushSid();
    assert.deepEqual(endCalls(calls).map((call) => call.url), [`${urls[0]}/end`]);
  });
});

test("integrasi SID: level turun karena gempa penentu berakhir memperbarui peringatan yang sama", async () => {
  await withSid(200, async (calls) => {
    const main = quake(3, null, FELT, 5.6);
    const unfelt = quake(1, null, "", 4.0);

    await arrange({ quakes: [main, unfelt] });
    assert.equal((await runAlertCheck()).level, "ORANGE");
    await flushSid();
    const down = await nextCycle([quake(25, null, FELT, 5.6), unfelt]);
    assert.equal(down.level, "YELLOW");
    assert.equal(down.saved, true);
    await flushSid();

    const puts = putCalls(calls);
    assert.equal(puts.length, 2);
    assert.equal(puts[1].url, puts[0].url);
    assert.equal(puts[1].body?.level, "waspada");
  });
});

test("integrasi SID: alert yang disimpan ulang setelah database pulih memakai external_id yang sudah dikirim", async () => {
  await withSid(200, async (calls) => {
    process.env.BMKG_TSUNAMI_STATUS = "AWAS";
    await arrange({ dbDown: true });
    assert.equal((await runAlertCheck()).ok, false);
    await flushSid();
    const puts = putCalls(calls);
    assert.equal(puts.length, 1);
    const sentId = decodeURIComponent(puts[0].url.split("/alerts/")[1]);

    assert.equal((await nextCycle([], { dbDown: false })).saved, true);
    assert.equal(state.latest?.sidExternalId, sentId);

    restartBackend();
    delete process.env.BMKG_TSUNAMI_STATUS;
    await nextCycle([], { recent: [state.latest!] });
    await flushSid();
    assert.deepEqual(endCalls(calls).map((call) => call.url), [`${puts[0].url}/end`]);
  });
});

test("database mati saat status tsunami resmi sudah berlaku: tanpa push dan peringatan SID ulang", async () => {
  await withSid(200, async (calls) => {
    process.env.BMKG_TSUNAMI_STATUS = "SIAGA";
    await arrange({ subscribers: 1 });
    assert.equal((await runAlertCheck()).saved, true);
    await flushSid();
    assert.equal(state.sent.length, 1);
    assert.equal(putCalls(calls).length, 1);

    for (let cycle = 0; cycle < 3; cycle++) {
      const result = await nextCycle([], { dbDown: true, sent: state.sent });
      assert.equal(result.level, "ORANGE");
      assert.equal(result.ok, false, "siklus tanpa database harus tercatat gagal");
      await flushSid();
    }
    assert.equal(state.sent.length, 1);
    assert.equal(putCalls(calls).length, 1);

    const recovered = await nextCycle([], { sent: state.sent });
    await flushSid();
    assert.equal(recovered.ok, true);
    assert.equal(recovered.saved, false);
    assert.equal(state.sent.length, 1);
    assert.equal(putCalls(calls).length, 1);
  });
});

test("database mati saat alert gempa sudah berlaku: susulan hanya memperbarui peringatan SID yang sama, sekali", async () => {
  await withSid(200, async (calls) => {
    const main = quake(3, null, FELT, 5.6);
    const aftershock = quake(1, null, FELT, 4.0);

    await arrange({ quakes: [main], subscribers: 1 });
    await runAlertCheck();
    await flushSid();

    assert.equal((await nextCycle([main], { dbDown: true, sent: state.sent })).ok, false);
    await flushSid();
    assert.equal(putCalls(calls).length, 1);

    for (let cycle = 0; cycle < 3; cycle++) {
      const result = await nextCycle([main, aftershock], { dbDown: true, sent: state.sent });
      assert.equal(result.ok, false);
      await flushSid();
    }
    assert.equal(state.sent.length, 1);
    assert.equal(putCalls(calls).length, 2);

    // Database pulih: perpanjangan yang gagal ditulis disusulkan, tanpa push.
    const recovered = await nextCycle([main, aftershock], { sent: state.sent });
    await flushSid();
    assert.equal(recovered.extended, true);
    assert.equal(recovered.ok, true);
    assert.equal(state.latest?.episodeEventCount, 2);
    assert.equal(state.sent.length, 1);
    assert.equal(new Set(putCalls(calls).map((call) => call.url)).size, 1);
  });
});

test("database mati saat alert berlaku: level naik tetap mengirim push sekali", async () => {
  const unfelt = quake(2, null, "", 5.0);
  const felt = quake(1, null, FELT, 4.2);

  await arrange({ quakes: [unfelt], subscribers: 1 });
  assert.equal((await runAlertCheck()).level, "YELLOW");
  assert.equal(state.sent.length, 1);
  // Siklus nyata berjarak 60 detik; di sini cukup agar waktu simpan kedua alert berbeda.
  await new Promise((resolve) => setTimeout(resolve, 5));

  for (let cycle = 0; cycle < 2; cycle++) {
    const up = await nextCycle([unfelt, felt], { dbDown: true, sent: state.sent });
    assert.equal(up.level, "ORANGE");
    assert.equal(state.sent.length, 2);
  }

  const recovered = await nextCycle([unfelt, felt], { sent: state.sent });
  assert.equal(recovered.saved, true);
  assert.equal(state.latest?.level, "ORANGE");
  assert.equal(state.sent.length, 2);
});

test("database mati saat alert berlaku: level turun tanpa push dan memakai external_id SID yang sama", async () => {
  await withSid(200, async (calls) => {
    const unfelt = quake(1, null, "", 4.0);
    await arrange({ quakes: [quake(3, null, FELT, 5.6), unfelt], subscribers: 1 });
    assert.equal((await runAlertCheck()).level, "ORANGE");
    await flushSid();

    const down = await nextCycle([quake(25, null, FELT, 5.6), unfelt], { dbDown: true, sent: state.sent });
    await flushSid();
    assert.equal(down.level, "YELLOW");
    assert.equal(state.sent.length, 1);
    const puts = putCalls(calls);
    assert.equal(puts.length, 2);
    assert.equal(puts[1].url, puts[0].url);
    assert.equal(puts[1].body?.level, "waspada");
  });
});

test("rekaman terakhir berakhir: level dihitung ulang dari data BMKG, bukan langsung GREEN", async (t) => {
  const endedQuake = record({
    level: "ORANGE",
    eventTime: hoursAgo(24.1),
    episodeStartedAt: hoursAgo(24.1),
    createdAt: hoursAgo(24.1),
  });

  await t.test("SIAGA berakhir, gempa WASPADA masih aktif", async () => {
    const unfelt = quake(20, null, "", 4.0);
    await arrange({ latest: endedQuake, quakes: [unfelt] });
    const current = await AlertService.getCurrentAlert();
    assert.equal(current?.level, "YELLOW");
    assert.equal(
      current?.activeUntil?.getTime(),
      new Date(unfelt.updatedAt).getTime() + 24 * 3_600_000
    );
  });

  await t.test("status AWAS diganti SIAGA, scheduler belum berjalan", async () => {
    process.env.BMKG_TSUNAMI_STATUS = "SIAGA";
    await arrange({ latest: record({ level: "RED", source: OFFICIAL }) });
    assert.equal(await currentLevel(), "ORANGE");
    delete process.env.BMKG_TSUNAMI_STATUS;
  });

  await t.test("tanpa ancaman lain tetap GREEN", async () => {
    await arrange({ latest: endedQuake });
    assert.equal(await currentLevel(), "GREEN");
  });

  await t.test("BMKG tidak terbaca tetap UNKNOWN", async () => {
    await arrange({ latest: endedQuake, bmkgUp: false });
    assert.equal(await currentLevel(), "UNKNOWN");
  });

  await t.test("evaluasi gagal menjadi UNKNOWN, bukan GREEN", async () => {
    await arrange({ latest: endedQuake, quakeThrows: true });
    assert.equal(await currentLevel(), "UNKNOWN");
  });
});
