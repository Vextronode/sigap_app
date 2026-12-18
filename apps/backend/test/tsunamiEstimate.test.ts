import assert from "node:assert/strict";
import { mock, test } from "node:test";

const feeds: Record<string, unknown> = {};

mock.module(new URL("../src/utils/httpRetryWrapper.ts", import.meta.url).href, {
  namedExports: {
    requestWithRetry: async (url: string) => {
      const feed = Object.entries(feeds).find(([suffix]) => url.endsWith(suffix));
      if (!feed) throw new Error(`URL tidak dimock: ${url}`);
      return feed[1];
    },
  },
});

mock.module(new URL("../src/repositories/earthquakeRecord.repository.ts", import.meta.url).href, {
  namedExports: {
    EarthquakeRecordRepository: {
      findSince: async () => [],
      findByEventTime: async () => null,
      upsert: async (data: Record<string, unknown>) => ({ id: "x", createdAt: new Date(), updatedAt: new Date(), ...data }),
    },
  },
});

const { BmkgService } = await import("../src/services/bmkg.service.js");

// Teks autogempa.json saat gempa M7,6 Bitung (2 Apr 2026) dan M7,7 NTT (15 Agu 2026).
const TSUNAMI_POTENTIAL = "Potensi tsunami untuk diteruskan pada masyarakat";

const atSecond = (hoursAgo: number) =>
  new Date(Math.floor((Date.now() - hoursAgo * 3_600_000) / 1000) * 1000);

const quake = (date: Date, extra: Record<string, string>) => ({
  Tanggal: "-",
  Jam: "-",
  DateTime: date.toISOString().replace(/\.\d+Z$/, "+00:00"),
  Kedalaman: "10 km",
  Magnitude: "7.1",
  Potensi: TSUNAMI_POTENTIAL,
  ...extra,
});

test("estimasi WASPADA hanya dari gempa berpotensi tsunami yang relevan untuk desa", async () => {
  delete process.env.BMKG_TSUNAMI_STATUS;
  const pangandaranTime = atSecond(2);
  // Gempa berpotensi tsunami yang lebih baru di Bitung, tidak dirasakan di wilayah desa.
  const bitung = quake(atSecond(1), { Coordinates: "1.20,126.10", Wilayah: "129 km Tenggara BITUNG-SULUT" });
  const pangandaran = quake(pangandaranTime, {
    Coordinates: "-7.90,108.40",
    Wilayah: "35 km BaratDaya PANGANDARAN-JABAR",
  });
  feeds["/publik/gempa"] = { Infogempa: { gempa: bitung } };
  feeds["/publik/gempa/m5"] = { Infogempa: { gempa: [bitung, pangandaran] } };
  feeds["/publik/gempa/dirasakan"] = { Infogempa: { gempa: [] } };

  const status = await BmkgService.getTsunamiStatus();

  assert.equal(status.status, "WASPADA");
  assert.equal(status.source, "BMKG (estimasi dari data gempa)");
  assert.equal(status.eventTime, pangandaranTime.toISOString());
});
