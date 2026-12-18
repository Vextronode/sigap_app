/**
 * Alamat feed gempa BMKG. BMKG_TEWS_BASE_URL kosong berarti BMKG asli. Hanya diisi untuk uji
 * alur alert dengan BMKG tiruan pada branch uji; shakemap tiruan disajikan dari aset frontend
 * karena container tiruan tidak dapat dijangkau browser warga.
 */
const withTrailingSlash = (url: string): string => (url.endsWith("/") ? url : `${url}/`);

const mockBaseUrl = process.env.BMKG_TEWS_BASE_URL
  ? withTrailingSlash(process.env.BMKG_TEWS_BASE_URL)
  : null;

// Sejak Desember 2026 data.bmkg.go.id/DataMKG/TEWS/*.json dialihkan BMKG (301) ke www.bmkg.go.id/publik/gempa.
export const BMKG_AUTOGEMPA_URL = mockBaseUrl
  ? `${mockBaseUrl}autogempa.json`
  : "https://www.bmkg.go.id/publik/gempa";
export const BMKG_GEMPA_TERKINI_URL = mockBaseUrl
  ? `${mockBaseUrl}gempaterkini.json`
  : "https://www.bmkg.go.id/publik/gempa/m5";
export const BMKG_GEMPA_DIRASAKAN_URL = mockBaseUrl
  ? `${mockBaseUrl}gempadirasakan.json`
  : "https://www.bmkg.go.id/publik/gempa/dirasakan";

export const BMKG_SHAKEMAP_BASE_URL = withTrailingSlash(
  process.env.BMKG_SHAKEMAP_BASE_URL || mockBaseUrl || "https://data.bmkg.go.id/DataMKG/TEWS/",
);
