import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, mock, test } from "node:test";

// Skenario v1.4.0 dari server BMKG tiruan sungguhan sampai Decision Engine, tanpa database.
const PORT = 8951;
const BASE = `http://127.0.0.1:${PORT}`;
process.env.BMKG_TEWS_BASE_URL = `${BASE}/DataMKG/TEWS/`;
process.env.EARTHQUAKE_CACHE_TTL_MS = "0";
delete process.env.BMKG_TSUNAMI_STATUS;

mock.module(new URL("../src/repositories/earthquakeRecord.repository.ts", import.meta.url).href, {
  namedExports: {
    EarthquakeRecordRepository: {
      findSince: async () => [],
      findByEventTime: async () => null,
      upsert: async (data: Record<string, unknown>) => ({ id: "x", ...data }),
    },
  },
});

const { EarthquakeService } = await import("../src/services/earthquake.service.js");
const { BmkgService } = await import("../src/services/bmkg.service.js");
const { DecisionEngineService } = await import("../src/services/decisionEngine.service.js");

const dataDir = mkdtempSync(join(tmpdir(), "bmkg-tiruan-"));
const server = spawn(
  process.execPath,
  [fileURLToPath(new URL("../../../tools/bmkg-tiruan/server.mjs", import.meta.url))],
  { env: { PATH: process.env.PATH, PORT: String(PORT), DATA_DIR: dataDir }, stdio: ["ignore", "pipe", "inherit"] },
);
await new Promise<void>((resolve, reject) => {
  server.stdout.once("data", () => resolve());
  server.once("exit", (code) => reject(new Error(`BMKG tiruan berhenti (${code})`)));
});
after(() => {
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
});

const post = async (path: string, body: object) => {
  const res = await fetch(`${BASE}/_kendali/${path}`, { method: "POST", body: JSON.stringify(body) });
  assert.equal(res.status, 200);
};

const evaluateScenario = async (skenario: string) => {
  await post("kosongkan", {});
  await post("terbit", { skenario });
  const earthquakes = await EarthquakeService.getActiveEvents();
  const tsunami = await BmkgService.getTsunamiStatus();
  return { tsunami, result: DecisionEngineService.evaluate({ earthquakes, tsunami }) };
};

test("potensi-tsunami: estimasi WASPADA dari teks Potensi BMKG", async () => {
  const { tsunami, result } = await evaluateScenario("potensi-tsunami");
  assert.equal(tsunami.status, "WASPADA");
  assert.equal(result.level, "YELLOW");
  assert.equal(result.source, "BMKG (estimasi dari data gempa)");
});

test("parigi-sulteng: tetap GREEN", async () => {
  const { result } = await evaluateScenario("parigi-sulteng");
  assert.equal(result.level, "GREEN");
});

test("parigi-dekat: ORANGE", async () => {
  const { tsunami, result } = await evaluateScenario("parigi-dekat");
  assert.equal(tsunami.status, "NORMAL");
  assert.equal(result.level, "ORANGE");
});
