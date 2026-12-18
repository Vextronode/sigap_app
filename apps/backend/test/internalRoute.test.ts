import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

process.env.CRON_SECRET = "rahasia-cron-uji";

let cycles = 0;

mock.module(new URL("../src/scheduler/alert.scheduler.ts", import.meta.url).href, {
  namedExports: {
    CycleInProgressError: class extends Error {},
    runAlertCheck: async () => {
      cycles++;
      return { ok: true, saved: false, extended: false, level: "GREEN" };
    },
  },
});

const { default: express } = await import("express");
const { internalRouter } = await import("../src/routes/internal.route.js");

let server: Server;
let base = "";

before(async () => {
  const app = express();
  app.use("/internal", internalRouter);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/internal/run-scheduler`;
});

after(() => server.close());

const headers = { "x-cron-secret": "rahasia-cron-uji" };

test("run-scheduler lewat POST dengan CRON_SECRET menjalankan satu siklus", async () => {
  const before = cycles;
  const response = await fetch(base, { method: "POST", headers });
  assert.equal(response.status, 200);
  assert.equal(cycles, before + 1);
});

test("run-scheduler tanpa CRON_SECRET ditolak 401", async () => {
  const before = cycles;
  const response = await fetch(base, { method: "POST" });
  assert.equal(response.status, 401);
  assert.equal(cycles, before);
});

test("run-scheduler lewat GET tidak menjalankan siklus walau CRON_SECRET benar (K1)", async () => {
  const before = cycles;
  const response = await fetch(base, { headers });
  assert.equal(response.status, 404);
  assert.equal(cycles, before);
});
