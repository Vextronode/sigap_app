import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

type Sub = { endpoint: string; p256dh: string; auth: string };

const state = {
  subscriptions: [] as Sub[],
  /** Status HTTP penolakan per endpoint; endpoint tanpa entri berhasil terkirim. */
  failures: new Map<string, number>(),
  deleted: [] as string[],
  inFlight: 0,
  maxInFlight: 0,
  timeouts: [] as unknown[],
  upserts: 0,
  bodies: [] as string[],
  findLatestArgs: [] as unknown[],
  /** Database tidak bisa dibaca maupun ditulis. */
  dbDown: false,
};

const whenDbUp = <T>(value: () => T) => {
  if (state.dbDown) throw new Error("db down");
  return value();
};

const src = (path: string) => new URL(`../src/${path}`, import.meta.url).href;

mock.module(src("config/prisma.ts"), {
  namedExports: {
    prisma: {
      pushSubscription: {
        findMany: async () => whenDbUp(() => state.subscriptions),
        deleteMany: async ({ where }: { where: { endpoint: { in: string[] } } }) =>
          whenDbUp(() => {
            state.deleted.push(...where.endpoint.in);
            return { count: where.endpoint.in.length };
          }),
        upsert: async () => {
          state.upserts++;
          return {};
        },
        count: async () => state.subscriptions.length,
      },
      notificationLog: {
        create: async () => whenDbUp(() => ({})),
        findFirst: async (args: unknown) => {
          state.findLatestArgs.push(args);
          return null;
        },
      },
    },
  },
});

mock.module(src("config/webPush.ts"), {
  namedExports: {
    VAPID_PUBLIC_KEY: "",
    webpush: {
      sendNotification: async (
        subscription: { endpoint: string },
        _body: string,
        options: { timeout?: number }
      ) => {
        state.timeouts.push(options.timeout);
        state.bodies.push(_body);
        state.inFlight++;
        state.maxInFlight = Math.max(state.maxInFlight, state.inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        state.inFlight--;
        const statusCode = state.failures.get(subscription.endpoint);
        if (statusCode !== undefined) {
          throw Object.assign(new Error(`HTTP ${statusCode}`), { statusCode });
        }
        return { statusCode: 201 };
      },
    },
  },
});

const { NotificationService } = await import("../src/services/notification.service.js");
const { NotificationController } = await import("../src/controllers/notification.controller.js");

const notification = {
  payload: { alertId: null, level: "ORANGE", title: "t", body: "b" },
  ttlSeconds: 60,
  urgency: "high",
} as unknown as Parameters<typeof NotificationService.dispatch>[0];

const subs = (count: number, prefix = "ok"): Sub[] =>
  Array.from({ length: count }, (_, index) => ({
    endpoint: `https://fcm.googleapis.com/fcm/send/${prefix}-${index}`,
    p256dh: "p",
    auth: "a",
  }));

beforeEach(() => {
  state.subscriptions = [];
  state.failures = new Map();
  state.deleted = [];
  state.inFlight = 0;
  state.maxInFlight = 0;
  state.timeouts = [];
  state.upserts = 0;
  state.dbDown = false;
  NotificationService.resetSubscriptionCache();
});

test("dispatch paling banyak 50 pengiriman bersamaan dengan timeout 10 detik", async () => {
  state.subscriptions = subs(180);
  const result = await NotificationService.dispatch(notification);

  assert.equal(result.sent, 180);
  assert.equal(state.maxInFlight, 50);
  assert.ok(state.timeouts.every((timeout) => timeout === 10_000));
});

test("subscription 400/403/404/410 dihapus bila ada pengiriman lain yang berhasil", async () => {
  const [ok, bad400, bad403, gone404, gone410, serverError] = subs(6);
  state.subscriptions = [ok, bad400, bad403, gone404, gone410, serverError];
  state.failures = new Map([
    [bad400.endpoint, 400],
    [bad403.endpoint, 403],
    [gone404.endpoint, 404],
    [gone410.endpoint, 410],
    [serverError.endpoint, 500],
  ]);

  const result = await NotificationService.dispatch(notification);

  assert.equal(result.sent, 1);
  assert.deepEqual(
    [...state.deleted].sort(),
    [bad400.endpoint, bad403.endpoint, gone404.endpoint, gone410.endpoint].sort()
  );
});

test("400/403 tidak dihapus bila seluruh pengiriman gagal; 404/410 tetap dihapus", async () => {
  const [bad400, bad403, gone410] = subs(3);
  state.subscriptions = [bad400, bad403, gone410];
  state.failures = new Map([
    [bad400.endpoint, 400],
    [bad403.endpoint, 403],
    [gone410.endpoint, 410],
  ]);

  await NotificationService.dispatch(notification);

  assert.deepEqual(state.deleted, [gone410.endpoint]);
});

const VALID_P256DH = Buffer.alloc(65, 4).toString("base64url");
const VALID_AUTH = Buffer.alloc(16, 1).toString("base64url");

const callSubscribe = async (keys: { p256dh: unknown; auth: unknown }) => {
  let statusCode = 0;
  const res = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  };
  await NotificationController.subscribe(
    { body: { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys }, headers: {} } as never,
    res as never
  );
  return statusCode;
};

test("subscribe menolak kunci yang tidak sesuai format Web Push", async () => {
  assert.equal(await callSubscribe({ p256dh: "abc", auth: VALID_AUTH }), 400);
  assert.equal(await callSubscribe({ p256dh: VALID_P256DH, auth: "abc" }), 400);
  assert.equal(await callSubscribe({ p256dh: `${VALID_P256DH}!`, auth: VALID_AUTH }), 400);
  assert.equal(await callSubscribe({ p256dh: 123, auth: VALID_AUTH }), 400);
  assert.equal(state.upserts, 0);

  assert.equal(await callSubscribe({ p256dh: VALID_P256DH, auth: VALID_AUTH }), 201);
  assert.equal(state.upserts, 1);
});

const withSimulation = async (value: string | undefined, run: () => Promise<void>) => {
  const previous = process.env.NOTIFICATION_SIMULATION_ENABLED;
  if (value === undefined) delete process.env.NOTIFICATION_SIMULATION_ENABLED;
  else process.env.NOTIFICATION_SIMULATION_ENABLED = value;
  NotificationService.resetSimulationCooldown();
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.NOTIFICATION_SIMULATION_ENABLED;
    else process.env.NOTIFICATION_SIMULATION_ENABLED = previous;
  }
};

test("simulasi ditolak bila NOTIFICATION_SIMULATION_ENABLED tidak true (ADR-056)", async () => {
  state.subscriptions = subs(2);
  state.bodies = [];
  for (const value of [undefined, "false", "yes"]) {
    await withSimulation(value, async () => {
      assert.deepEqual(await NotificationService.runSimulation(), { status: "disabled" });
    });
  }
  assert.equal(state.bodies.length, 0);
});

test("simulasi terkirim dengan penanda tray dan gambar sendiri, lalu jeda 60 detik", async () => {
  state.subscriptions = subs(2);
  state.bodies = [];
  await withSimulation("true", async () => {
    const now = Date.parse("2026-12-02T03:00:00Z");
    const first = await NotificationService.runSimulation(now);
    assert.equal(first.status, "sent");
    assert.deepEqual(first.status === "sent" && first.result, { total: 2, sent: 2, failed: 0 });

    const payload = JSON.parse(state.bodies[0]);
    assert.equal(payload.tag, "sigap-simulasi");
    assert.equal(payload.image, "/assets/image/shakemap-simulasi-pangandaran.jpg");
    assert.match(payload.title, /^\[SIMULASI\]/);

    assert.deepEqual(await NotificationService.runSimulation(now + 1_000), {
      status: "cooldown",
      retryAfterSeconds: 59,
    });
    assert.deepEqual(NotificationService.getSimulationStatus(now + 30_000), { enabled: true, retryAfterSeconds: 30 });
    assert.equal((await NotificationService.runSimulation(now + 60_000)).status, "sent");
  });
});

test("simulasi tanpa subscriber tidak memulai jeda", async () => {
  state.subscriptions = [];
  await withSimulation("true", async () => {
    assert.deepEqual(await NotificationService.runSimulation(), { status: "no-subscribers" });
    assert.equal(NotificationService.getSimulationStatus().retryAfterSeconds, 0);
  });
});

test("simulasi tidak membatalkan notifikasi kembali aman setelah SIAGA (ADR-047)", async () => {
  state.subscriptions = subs(1);
  NotificationService.resetLastSent();
  await NotificationService.dispatch(notification);
  assert.equal(await NotificationService.isAllClearDue(), true);

  await withSimulation("true", async () => {
    assert.equal((await NotificationService.runSimulation()).status, "sent");
  });
  assert.equal(await NotificationService.isAllClearDue(), true);
});

test("log notifikasi terakhir dari database melewati log simulasi", async () => {
  NotificationService.resetLastSent();
  state.findLatestArgs = [];
  await NotificationService.isAllClearDue();
  assert.deepEqual(
    (state.findLatestArgs[0] as { where?: unknown }).where,
    { triggeredBy: { not: "MANUAL_SIMULATION" } }
  );
});

test("database gagal saat dispatch: daftar subscriber dari pembacaan terakhir tetap dikirimi (A3)", async () => {
  state.subscriptions = subs(2);
  await NotificationService.dispatch(notification);

  state.dbDown = true;
  state.timeouts = [];
  const result = await NotificationService.dispatch(notification);
  assert.deepEqual(result, { total: 2, sent: 2, failed: 0 });
  assert.equal(state.timeouts.length, 2);
});

test("daftar subscriber dimuat saat backend mulai; database gagal saat mulai tidak melempar (A3)", async () => {
  state.subscriptions = subs(1);
  await NotificationService.preloadSubscriptions();
  state.dbDown = true;
  assert.deepEqual(await NotificationService.dispatch(notification), { total: 1, sent: 1, failed: 0 });

  NotificationService.resetSubscriptionCache();
  await NotificationService.preloadSubscriptions();
});

test("database gagal dan daftar subscriber belum pernah terbaca: dispatch melempar (A3)", async () => {
  state.dbDown = true;
  await assert.rejects(NotificationService.dispatch(notification), /db down/);
});

test("pembacaan berikutnya yang berhasil memperbarui salinan daftar subscriber (A3)", async () => {
  state.subscriptions = subs(1);
  await NotificationService.dispatch(notification);
  state.subscriptions = subs(3);
  await NotificationService.dispatch(notification);

  state.dbDown = true;
  assert.equal((await NotificationService.dispatch(notification)).total, 3);
});

test("penghapusan subscription kedaluwarsa gagal tidak menggagalkan dispatch; endpoint dibuang dari salinan (A3)", async () => {
  state.subscriptions = [...subs(1), ...subs(1, "gone")];
  await NotificationService.dispatch(notification);

  state.dbDown = true;
  state.failures.set(subs(1, "gone")[0].endpoint, 410);
  assert.deepEqual(await NotificationService.dispatch(notification), { total: 2, sent: 1, failed: 1 });

  state.failures = new Map();
  assert.deepEqual(await NotificationService.dispatch(notification), { total: 1, sent: 1, failed: 0 });
});
