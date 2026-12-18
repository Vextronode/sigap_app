// BMKG tiruan untuk uji alur alert SIGAP (branch uji/bmkg-tiruan, tidak di-merge).
// Menyajikan autogempa.json, gempaterkini.json, dan gempadirasakan.json dengan bentuk feed
// BMKG asli, ditambah endpoint kendali /_kendali/* yang dipanggil kendali.mjs.
// Hanya berjalan di network internal compose; tidak dipublish ke internet.
import { createServer } from "node:http";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FIELD_REVISI, SKENARIO } from "./skenario.mjs";

const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = process.env.DATA_DIR ?? "/data";
const STATE_FILE = join(DATA_DIR, "state.json");
const SHAKEMAP_FILE = process.env.SHAKEMAP_FILE ?? "shakemap-simulasi-pangandaran.jpg";
const LABEL = "[SIMULASI] ";
const MAX_ITEMS = 15;
const MAX_EVENTS = 60;
const DELAY_LAMBAT_MS = 8000;
const POTENSI_DIRASAKAN = "Gempa ini dirasakan untuk diteruskan pada masyarakat";
const POTENSI_TIDAK = "Tidak berpotensi tsunami";
// Teks BMKG pada gempa Bitung (2 Apr 2026) dan NTT (15 Agu 2026).
const POTENSI_TSUNAMI = "Potensi TSUNAMI untuk diteruskan pada masyarakat";
const DAY_MS = 24 * 60 * 60 * 1000;
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const GANGGUAN = ["normal", "mati", "lambat", "rusak"];

// Riwayat awal: salinan feed BMKG asli 9 Des 2026 (berlabel [SIMULASI], tidak ada yang relevan
// untuk Desa Cibenda). Feed BMKG asli tidak pernah kosong; tanpa riwayat ini autogempa.json
// membalas 404 dan smoke test deploy gagal.
const RIWAYAT_AWAL = JSON.parse(readFileSync(new URL("./riwayat-awal.json", import.meta.url), "utf8"));

// ---------------------------------------------------------------------------
// State (disimpan ke volume agar feed tidak hilang saat container restart, seperti BMKG)
// ---------------------------------------------------------------------------

const loadState = () => {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return { gangguan: "normal", events: [] };
  }
};

let state = loadState();

const saveState = () => {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(`${STATE_FILE}.tmp`, JSON.stringify(state, null, 2));
  renameSync(`${STATE_FILE}.tmp`, STATE_FILE);
};

// ---------------------------------------------------------------------------
// Format item BMKG
// ---------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, "0");

const formatTime = (iso) => {
  const utc = new Date(iso);
  const wib = new Date(utc.getTime() + 7 * 60 * 60 * 1000);
  return {
    Tanggal: `${pad(wib.getUTCDate())} ${BULAN[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`,
    Jam: `${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())} WIB`,
    DateTime: `${utc.toISOString().slice(0, 19)}+00:00`,
  };
};

const baseItem = (event, wilayah) => ({
  ...formatTime(event.dateTime),
  Coordinates: `${event.lat.toFixed(2)},${event.lon.toFixed(2)}`,
  Lintang: `${Math.abs(event.lat).toFixed(2)} ${event.lat < 0 ? "LS" : "LU"}`,
  Bujur: `${Math.abs(event.lon).toFixed(2)} ${event.lon < 0 ? "BB" : "BT"}`,
  Magnitude: event.magnitudo.toFixed(1),
  Kedalaman: `${event.kedalaman} km`,
  Wilayah: LABEL + wilayah,
});

const inTerkini = (event) => event.magnitudo >= 5;
const isFelt = (event) => event.dirasakan.trim() !== "";
const newestFirst = (a, b) => b.dateTime.localeCompare(a.dateTime);

const potensiTerkini = (event) => (event.potensiTsunami ? POTENSI_TSUNAMI : POTENSI_TIDAK);

const terkiniItem = (event) => ({ ...baseItem(event, event.wilayahTerkini), Potensi: potensiTerkini(event) });

const dirasakanItem = (event) => ({ ...baseItem(event, event.wilayahDirasakan), Dirasakan: event.dirasakan });

const autoItem = (event) => ({
  ...baseItem(event, isFelt(event) ? event.wilayahDirasakan : event.wilayahTerkini),
  Potensi: inTerkini(event) ? potensiTerkini(event) : POTENSI_DIRASAKAN,
  ...(isFelt(event) ? { Dirasakan: event.dirasakan } : {}),
  Shakemap: SHAKEMAP_FILE,
});

// Item dengan waktu dan koordinat tidak valid untuk mode gangguan "rusak".
const brokenItem = () => ({
  Tanggal: "-", Jam: "-", DateTime: "bukan-waktu", Coordinates: "x,y", Lintang: "-", Bujur: "-",
  Magnitude: "abc", Kedalaman: "- km", Wilayah: `${LABEL}item rusak`, Potensi: POTENSI_TIDAK, Dirasakan: "II Cibenda",
});

const byDateTimeDesc = (a, b) => b.DateTime.localeCompare(a.DateTime);
const withHistory = (items, history) => [...items, ...history].sort(byDateTimeDesc).slice(0, MAX_ITEMS);

const feeds = () => {
  const sorted = [...state.events].sort(newestFirst);
  const terkini = withHistory(sorted.filter(inTerkini).map(terkiniItem), RIWAYAT_AWAL.gempaterkini);
  const dirasakan = withHistory(sorted.filter(isFelt).map(dirasakanItem), RIWAYAT_AWAL.gempadirasakan);
  if (state.gangguan === "rusak") {
    terkini.splice(1, 0, brokenItem());
    dirasakan.splice(1, 0, brokenItem());
  }
  const latest = sorted.find((event) => inTerkini(event) || isFelt(event));
  const auto = latest ? autoItem(latest) : null;
  return {
    "autogempa.json": {
      Infogempa: { gempa: auto && auto.DateTime > RIWAYAT_AWAL.autogempa.DateTime ? auto : RIWAYAT_AWAL.autogempa },
    },
    "gempaterkini.json": { Infogempa: { gempa: terkini } },
    "gempadirasakan.json": { Infogempa: { gempa: dirasakan } },
  };
};

// ---------------------------------------------------------------------------
// Kendali
// ---------------------------------------------------------------------------

const publish = (name) => {
  const scenario = SKENARIO[name];
  if (!scenario) throw new Error(`Skenario tidak dikenal: ${name}`);
  const now = Date.now();
  let time = scenario.berakhirDalamMenit ? now - DAY_MS + scenario.berakhirDalamMenit * 60_000 : now;
  time = Math.floor(time / 1000) * 1000;
  // Backend menyatukan feed per DateTime; dua gempa pada detik yang sama akan terbaca satu kejadian.
  const taken = new Set(state.events.map((item) => item.dateTime));
  while (taken.has(new Date(time).toISOString())) time += 1000;
  const event = {
    skenario: name,
    dateTime: new Date(time).toISOString(),
    lat: scenario.lat,
    lon: scenario.lon,
    magnitudo: scenario.magnitudo,
    kedalaman: scenario.kedalaman,
    wilayahTerkini: scenario.wilayahTerkini,
    wilayahDirasakan: scenario.wilayahDirasakan,
    dirasakan: scenario.dirasakan,
    potensiTsunami: scenario.potensiTsunami ?? false,
  };
  if (!inTerkini(event) && !isFelt(event)) {
    throw new Error("Gempa M < 5,0 yang tidak dirasakan tidak muncul di feed BMKG mana pun.");
  }
  state.events = [event, ...state.events].sort(newestFirst).slice(0, MAX_EVENTS);
  saveState();
  return event;
};

const revise = (name, changes) => {
  const event = [...state.events].sort(newestFirst).find((item) => item.skenario === name);
  if (!event) throw new Error(`Skenario ${name} belum pernah diterbitkan.`);
  for (const [field, raw] of Object.entries(changes)) {
    const parse = FIELD_REVISI[field];
    if (!parse) throw new Error(`Field tidak bisa direvisi: ${field} (pilihan: ${Object.keys(FIELD_REVISI).join(", ")})`);
    const value = parse(raw);
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`Nilai ${field} bukan angka.`);
    event[field] = value;
  }
  saveState();
  return event;
};

const setDisturbance = (mode) => {
  if (!GANGGUAN.includes(mode)) throw new Error(`Mode gangguan: ${GANGGUAN.join(", ")}`);
  state.gangguan = mode;
  saveState();
  return { gangguan: mode };
};

const clearFeed = () => {
  state.events = [];
  saveState();
  return { events: 0 };
};

const status = () => ({
  gangguan: state.gangguan,
  events: [...state.events].sort(newestFirst).map((event) => ({
    skenario: event.skenario,
    dateTime: event.dateTime,
    magnitudo: event.magnitudo,
    dirasakan: event.dirasakan,
    aktif: Date.now() - Date.parse(event.dateTime) <= DAY_MS,
  })),
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const send = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

const readBody = async (req) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const serveFeed = async (res, file) => {
  if (state.gangguan === "mati") return send(res, 503, { message: "Service Unavailable" });
  if (state.gangguan === "lambat") await sleep(DELAY_LAMBAT_MS);
  return send(res, 200, feeds()[file]);
};

const CONTROL = {
  "POST /_kendali/terbit": (body) => publish(body.skenario),
  "POST /_kendali/revisi": (body) => revise(body.skenario, body.ubah ?? {}),
  "POST /_kendali/gangguan": (body) => setDisturbance(body.mode),
  "POST /_kendali/kosongkan": () => clearFeed(),
  "GET /_kendali/status": () => status(),
  "GET /_kendali/skenario": () => SKENARIO,
};

createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  const feed = path.match(/^\/DataMKG\/TEWS\/(autogempa|gempaterkini|gempadirasakan)\.json$/);
  try {
    if (req.method === "GET" && feed) return await serveFeed(res, `${feed[1]}.json`);
    const handler = CONTROL[`${req.method} ${path}`];
    if (!handler) return send(res, 404, { message: "Not Found" });
    return send(res, 200, handler(await readBody(req)));
  } catch (error) {
    return send(res, 400, { message: error instanceof Error ? error.message : String(error) });
  }
}).listen(PORT, () => {
  console.log(`[bmkg-tiruan] siap di port ${PORT}, gangguan=${state.gangguan}, ${state.events.length} gempa tersimpan`);
});
