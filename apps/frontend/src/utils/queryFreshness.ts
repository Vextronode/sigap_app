type QueryFreshness = {
  isError: boolean;
  data: unknown;
  dataUpdatedAt: number;
};

/** Waktu data dari cache service worker dibuat server (ms), per objek data. */
const cachedAt = new WeakMap<object, number>();

export const CACHED_AT_HEADER = "x-sigap-cached-at";

/** Tandai data dari respons yang disajikan service worker dari cache. */
export const markCachedData = (value: unknown, at: number) => {
  if (value !== null && typeof value === "object") cachedAt.set(value, at);
};

export const getCachedAt = (value: unknown) =>
  value !== null && typeof value === "object" ? cachedAt.get(value) : undefined;

/**
 * TK-07: kegagalan memperbarui tidak menghapus data terakhir. Kartu menampilkan
 * tampilan error hanya bila data belum pernah berhasil dimuat.
 */
export const failedWithoutData = (query: QueryFreshness) =>
  query.isError && query.data === undefined;

/**
 * Waktu data yang tampil, bila data itu belum diperbarui: pembaruan terakhir gagal,
 * atau data disajikan dari cache service worker (server lambat atau tidak terjangkau).
 */
export const getStaleSince = (query: QueryFreshness) => {
  const cached = getCachedAt(query.data);
  if (query.isError && query.data !== undefined) return cached ?? query.dataUpdatedAt;
  return cached;
};
