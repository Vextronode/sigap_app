// CLI kendali BMKG tiruan. Dijalankan di dalam container lewat
// `bash deploy/sigap.sh bmkg-tiruan <perintah>`.
const SERVER = `http://127.0.0.1:${process.env.PORT ?? 8080}`;
const BACKEND = process.env.BACKEND_URL ?? "http://backend:3000";

const USAGE = `Perintah:
  terbit <skenario> [<skenario> ...]   Terbitkan gempa dari katalog
  revisi <skenario> <field=nilai> ...  Revisi gempa terakhir skenario itu (DateTime sama);
                                       field: magnitudo, kedalaman, dirasakan
  gangguan <normal|mati|lambat|rusak>  Atur gangguan feed
  kosongkan                            Hapus gempa simulasi dari feed (riwayat awal tetap, DB tidak disentuh)
  daftar                               Katalog skenario dan gempa yang sedang terbit
  periksa                              Alert berlaku dan level perangkat menurut backend`;

const call = async (method, path, body) => {
  const res = await fetch(`${SERVER}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? `HTTP ${res.status}`);
  return data;
};

const wib = (iso) =>
  new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 19).replace("T", " ") + " WIB";

const printEvents = (events) => {
  if (events.length === 0) return console.log("  (feed kosong)");
  for (const event of events) {
    console.log(
      `  ${wib(event.dateTime)}  M${event.magnitudo.toFixed(1)}  ${event.aktif ? "aktif   " : "berakhir"}  ${event.skenario}${event.dirasakan ? `  [dirasakan: ${event.dirasakan}]` : ""}`,
    );
  }
};

const getJson = async (url) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { code: res.status, body: await res.json() };
  } catch (error) {
    return { code: 0, body: { message: error instanceof Error ? error.message : String(error) } };
  }
};

const commands = {
  async terbit(names) {
    if (names.length === 0) throw new Error("Pakai: terbit <skenario> [<skenario> ...]");
    for (const name of names) {
      const event = await call("POST", "/_kendali/terbit", { skenario: name });
      console.log(`Terbit ${name}: M${event.magnitudo.toFixed(1)} DateTime ${wib(event.dateTime)}`);
    }
    console.log("Scheduler menangkapnya pada siklus berikutnya (cache feed 30 dtk + siklus 60 dtk).");
  },

  async revisi([name, ...pairs]) {
    if (!name || pairs.length === 0) throw new Error("Pakai: revisi <skenario> <field=nilai> ...");
    const ubah = Object.fromEntries(
      pairs.map((pair) => {
        const index = pair.indexOf("=");
        if (index < 1) throw new Error(`Format field=nilai: ${pair}`);
        return [pair.slice(0, index), pair.slice(index + 1)];
      }),
    );
    const event = await call("POST", "/_kendali/revisi", { skenario: name, ubah });
    console.log(`Revisi ${name} (DateTime tetap ${wib(event.dateTime)}): M${event.magnitudo.toFixed(1)}, ${event.kedalaman} km, dirasakan "${event.dirasakan}"`);
  },

  async gangguan([mode]) {
    await call("POST", "/_kendali/gangguan", { mode });
    console.log(`Gangguan feed: ${mode}`);
  },

  async kosongkan() {
    await call("POST", "/_kendali/kosongkan");
    console.log("Gempa simulasi dihapus dari feed (riwayat awal tetap). Rekaman di database tidak berubah.");
  },

  async daftar() {
    const catalog = await call("GET", "/_kendali/skenario");
    console.log("Katalog skenario:");
    for (const [name, scenario] of Object.entries(catalog)) {
      console.log(`  ${scenario.lakon.padEnd(3)} ${name.padEnd(17)} ${scenario.keterangan}`);
      console.log(`      harapan: ${scenario.harapan}`);
    }
    const current = await call("GET", "/_kendali/status");
    console.log(`\nGangguan feed: ${current.gangguan}`);
    console.log("Gempa di feed tiruan (terbaru dulu):");
    printEvents(current.events);
  },

  async periksa() {
    const current = await call("GET", "/_kendali/status");
    console.log(`Feed tiruan  : gangguan=${current.gangguan}, ${current.events.filter((e) => e.aktif).length} gempa aktif dari ${current.events.length}`);
    const alert = await getJson(`${BACKEND}/api/public/alerts/current`);
    const data = alert.body?.data;
    if (alert.code === 200 && data) {
      console.log(`Alert berlaku: ${data.level}  sumber="${data.source ?? "-"}"`);
      if (data.description) console.log(`               ${data.description}`);
    } else {
      console.log(`Alert berlaku: tidak terbaca (HTTP ${alert.code}) ${alert.body?.message ?? ""}`);
    }
    const device = await getJson(`${BACKEND}/api/public/device/status`);
    console.log(`Perangkat    : level=${device.body?.data?.level ?? `tidak terbaca (HTTP ${device.code})`}`);
    console.log("(Alert berlaku dan level perangkat di-cache backend sampai 60 detik.)");
  },
};

const [command, ...args] = process.argv.slice(2);
const run = commands[command];
if (!run) {
  console.log(USAGE);
  process.exit(command ? 1 : 0);
}
try {
  await run(args);
} catch (error) {
  console.error(`ERROR: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
