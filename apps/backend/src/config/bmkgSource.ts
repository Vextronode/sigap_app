/**
 * Alamat feed gempa BMKG. Kosong berarti BMKG asli. Hanya diisi untuk uji alur alert
 * dengan BMKG tiruan pada branch uji/bmkg-tiruan; shakemap tiruan disajikan dari aset
 * frontend karena container tiruan tidak dapat dijangkau browser warga.
 */
const withTrailingSlash = (url: string): string => (url.endsWith("/") ? url : `${url}/`);

export const BMKG_TEWS_BASE_URL = withTrailingSlash(
  process.env.BMKG_TEWS_BASE_URL || "https://data.bmkg.go.id/DataMKG/TEWS/",
);

export const BMKG_SHAKEMAP_BASE_URL = withTrailingSlash(
  process.env.BMKG_SHAKEMAP_BASE_URL || BMKG_TEWS_BASE_URL,
);
