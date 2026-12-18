import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

let findSinceCalls = 0;

mock.module(new URL("../src/utils/httpRetryWrapper.ts", import.meta.url).href, {
  namedExports: {
    requestWithRetry: async () => ({ Infogempa: { gempa: [] } }),
  },
});

mock.module(new URL("../src/repositories/earthquakeRecord.repository.ts", import.meta.url).href, {
  namedExports: {
    EarthquakeRecordRepository: {
      findSince: async () => {
        findSinceCalls += 1;
        return [];
      },
      findByEventTime: async () => null,
      upsert: async (data: Record<string, unknown>) => data,
    },
  },
});

const { BmkgService } = await import("../src/services/bmkg.service.js");

beforeEach(() => {
  delete process.env.BMKG_TSUNAMI_STATUS;
  findSinceCalls = 0;
});

// Polling dashboard tiap 60 detik per warga tidak boleh membaca database per request (TK-08).
test("status tsunami publik dilayani dari cache selama 60 detik", async (t) => {
  const start = Date.now();
  const now = t.mock.method(Date, "now", () => start);

  const first = await BmkgService.getPublicTsunamiStatus();
  const second = await BmkgService.getPublicTsunamiStatus();
  assert.equal(first.status, "NORMAL");
  assert.deepEqual(second, first);
  assert.equal(findSinceCalls, 1);

  now.mock.mockImplementation(() => start + 61_000);
  await BmkgService.getPublicTsunamiStatus();
  assert.equal(findSinceCalls, 2);
});

test("scheduler dan evaluasi alert tetap membaca status tsunami tanpa cache", async () => {
  await BmkgService.getTsunamiStatus();
  await BmkgService.getTsunamiStatus();
  assert.equal(findSinceCalls, 2);
});
