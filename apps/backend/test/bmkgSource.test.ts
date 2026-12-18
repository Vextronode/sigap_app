import assert from "node:assert/strict";
import { mock, test } from "node:test";

// Diisi sebelum modul dimuat karena base URL dibaca saat import.
process.env.BMKG_TEWS_BASE_URL = "http://bmkg-tiruan:8080/DataMKG/TEWS";
process.env.BMKG_SHAKEMAP_BASE_URL = "https://sigap.example.test/assets/image/";

const requested: string[] = [];
const now = new Date();
const bmkgTime = now.toISOString().replace(/\.\d+Z$/, "+00:00");
const quake = {
  Tanggal: "-",
  Jam: "-",
  DateTime: bmkgTime,
  Coordinates: "-7.95,108.40",
  Lintang: "7.95 LS",
  Bujur: "108.40 BT",
  Magnitude: "5.4",
  Kedalaman: "15 km",
  Wilayah: "[SIMULASI] Pusat gempa berada di laut 33 km Barat Daya Pangandaran",
};

mock.module(new URL("../src/utils/httpRetryWrapper.ts", import.meta.url).href, {
  namedExports: {
    requestWithRetry: async (url: string) => {
      requested.push(url);
      if (url.endsWith("autogempa.json")) {
        return {
          Infogempa: {
            gempa: { ...quake, Dirasakan: "III Cibenda", Shakemap: "shakemap-simulasi-pangandaran.jpg" },
          },
        };
      }
      if (url.endsWith("gempaterkini.json")) {
        return { Infogempa: { gempa: [{ ...quake, Potensi: "Tidak berpotensi tsunami" }] } };
      }
      return { Infogempa: { gempa: [{ ...quake, Dirasakan: "III Cibenda" }] } };
    },
  },
});

mock.module(new URL("../src/repositories/earthquakeRecord.repository.ts", import.meta.url).href, {
  namedExports: {
    EarthquakeRecordRepository: {
      findSince: async () => [],
      findByEventTime: async () => null,
      upsert: async (data: Record<string, unknown>) => ({ id: "x", createdAt: now, updatedAt: now, ...data }),
    },
  },
});

const { EarthquakeService } = await import("../src/services/earthquake.service.js");

test("BMKG_TEWS_BASE_URL mengarahkan ketiga feed ke BMKG tiruan dan shakemap ke base sendiri", async () => {
  const events = await EarthquakeService.getActiveEvents();

  assert.deepEqual(
    [...new Set(requested)].sort(),
    [
      "http://bmkg-tiruan:8080/DataMKG/TEWS/autogempa.json",
      "http://bmkg-tiruan:8080/DataMKG/TEWS/gempadirasakan.json",
      "http://bmkg-tiruan:8080/DataMKG/TEWS/gempaterkini.json",
    ],
  );
  assert.equal(events.length, 1);
  assert.equal(
    events[0].shakemap,
    "https://sigap.example.test/assets/image/shakemap-simulasi-pangandaran.jpg",
  );
  assert.equal(await EarthquakeService.isLiveDataAvailable(), true);
});
