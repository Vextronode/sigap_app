#!/usr/bin/env bash
# =============================================================================
# deploy/sigap.sh: satu pintu untuk menjalankan SIGAP dengan Docker Compose.
# Menyusun semua argumen compose (-f, --env-file, profil, file env DB, tag image)
# sehingga perintah docker compose tidak perlu diketik manual.
#
# Pemakaian: bash deploy/sigap.sh <perintah> [argumen]   (bisa dari folder mana pun)
# Jalankan `bash deploy/sigap.sh help` untuk daftar perintah.
#
# Tag image yang berjalan dicatat di .state/current_tag. Semua perintah memakai
# tag itu (bukan SIGAP_IMAGE_TAG di compose.env), agar container tidak dibuat
# ulang dengan versi lama tanpa disadari. compose.env hanya tag awal.
# =============================================================================
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$DEPLOY_DIR/.." && pwd)"
COMPOSE_FILE="$DEPLOY_DIR/compose.reference.yml"
COMPOSE_ENV="$DEPLOY_DIR/compose.env"
APP_ENV="$DEPLOY_DIR/sigap.env"
EXTERNAL_ENV="$DEPLOY_DIR/sigap.external.env"
STATE_DIR="$DEPLOY_DIR/.state"
BACKUP_DIR="$DEPLOY_DIR/backups"
DEPLOY_LOG="$STATE_DIR/deploy.log"

info() { echo "[sigap] $*"; }
warn() { echo "[sigap] PERINGATAN: $*" >&2; }
die() { echo "[sigap] ERROR: $*" >&2; exit 1; }

usage() {
  cat <<'EOF'
Pemakaian: bash deploy/sigap.sh <perintah> [argumen]

Rilis
  deploy <tag> [--migrate] [--no-build]
                            Build image <tag> dari checkout saat ini, jalankan, lalu smoke test.
                            Bila smoke gagal, otomatis kembali ke tag sebelumnya.
                            Deploy ulang tag yang sedang berjalan menyimpan image lama
                            sebagai <tag>-sebelum dan kembali ke image itu bila smoke gagal.
                            --migrate  : wajib bila ada migrasi pending (backup DB lalu konfirmasi)
                            --no-build : pakai image <tag> yang sudah ada
                            Exit: 0 = OK, 1 = gagal & rollback berhasil, 2 = rollback juga gagal
  up [--db local|external]  Jalankan stack dengan tag aktif (pertama kali: tag compose.env);
                            ditolak bila ada migrasi pending
  build                     Build image dengan tag aktif

Operasi
  down                      Hentikan stack (volume data TIDAK dihapus)
  restart [service]         Restart semua service atau satu service
  logs [service]            Ikuti log (200 baris terakhir)
  status                    Tag aktif/sebelumnya, status container, 10 baris deploy.log
  migrate                   Backup (mode local), tampilkan migrasi pending, konfirmasi, jalankan
  seed                      Isi data awal yang belum ada sesuai SIGAP_MODE (konfirmasi: ketik nama mode).
                            demo: role, permission, admin, perangkat, data inti desa contoh, data contoh
                            gempa dan alert. production: role, permission, admin, dan perangkat saja.
                            Tidak menimpa data yang sudah ada.
                            Opsi env: SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD (akun baru; akun yang sudah
                            ada hanya di-reset bila diisi; kosong = password acak ditampilkan sekali)
  health                   Cek /api/healthz dan /api/readyz lewat port web
  smoke                     health + beberapa endpoint publik dan halaman SPA
  shell <service>           Buka shell (sh) di container service
  set-mode demo|production  Ganti mode terkunci folder ini setelah SIGAP_MODE di sigap.env diubah
                            (perlu konfirmasi; database tidak diubah)

Data (hanya mode DB local)
  backup [label]            pg_dump -Fc ke deploy/backups/ beserta .sha256
  restore <file.dump>       Verifikasi sha256, stop backend, restore, start, smoke (perlu konfirmasi)
  clear-history             Kosongkan riwayat alert dan log notifikasi serta perangkat lama ESP32-01,
                            mis. sebelum launch (perlu konfirmasi; di mode production juga ketik
                            'production'; backend dan web di-restart)
  reset                     HAPUS stack beserta volume DB (perlu konfirmasi; ditolak di mode production)

Mode deploy: SIGAP_MODE=demo|production di deploy/sigap.env wajib diisi. Mode dikunci per
folder pada perintah pertama (.state/mode); perbedaan dengan sigap.env ditolak sampai set-mode.
Mode demo tidak boleh mengaktifkan integrasi SID; mode production tidak boleh mengaktifkan
simulasi notifikasi (NOTIFICATION_SIMULATION_ENABLED).

Uji alur alert dengan BMKG tiruan (branch uji/bmkg-tiruan, aktif bila BMKG_TEWS_BASE_URL terisi)
  bmkg-tiruan daftar        Katalog skenario dan gempa yang sedang terbit di feed tiruan
  bmkg-tiruan terbit <skenario> [...]
                            Terbitkan gempa; scheduler menangkapnya pada siklus berikutnya
  bmkg-tiruan revisi <skenario> <field=nilai> ...
                            Revisi gempa yang sudah terbit (DateTime sama), field: magnitudo,
                            kedalaman, dirasakan
  bmkg-tiruan gangguan normal|mati|lambat|rusak
                            Atur gangguan feed tiruan
  bmkg-tiruan kosongkan     Hapus gempa simulasi dari feed tiruan (riwayat awal tetap, database
                            tidak disentuh)
  bmkg-tiruan picu          Jalankan satu siklus scheduler sekarang (run-scheduler)
  bmkg-tiruan periksa       Alert berlaku, level perangkat, 5 alert dan 5 log notifikasi terakhir,
                            log scheduler dan SID 10 menit terakhir
  bmkg-tiruan berhenti      Hentikan dan hapus container BMKG tiruan (data feed tetap di volume)

File konfigurasi (salin dari *.example, chmod 600):
  deploy/compose.env           variabel compose (proyek, tag awal, port host)
  deploy/sigap.env             env runtime aplikasi (+ container db untuk mode local)
  deploy/sigap.external.env    variabel DB untuk mode external (menimpa sigap.env)
EOF
}

# Ambil nilai assignment terakhir yang tidak di-comment. File env tidak pernah di-source.
env_get() {
  local file="$1" key="$2"
  grep -E "^${key}=" "$file" 2>/dev/null | tail -n 1 | cut -d= -f2- || true
}

state_get() {
  [[ -f "$STATE_DIR/$1" ]] && tr -d '[:space:]' < "$STATE_DIR/$1" || true
}

state_set() {
  mkdir -p "$STATE_DIR"
  echo "$2" > "$STATE_DIR/$1"
}

lower_value() { tr -d '[:space:]' | tr '[:upper:]' '[:lower:]'; }

# ---------------------------------------------------------------------------
# Mode deploy (demo | production) dari SIGAP_MODE di sigap.env, dikunci per folder di
# .state/mode agar folder production tidak berubah menjadi demo karena salah edit (ADR-055).
# ---------------------------------------------------------------------------
SIGAP_MODE=""
load_mode() {
  local locked
  SIGAP_MODE="$(env_get "$APP_ENV" SIGAP_MODE | lower_value)"
  [[ "$SIGAP_MODE" == "demo" || "$SIGAP_MODE" == "production" ]] \
    || die "SIGAP_MODE di deploy/sigap.env wajib diisi demo atau production."
  locked="$(state_get mode)"
  if [[ -z "$locked" ]]; then
    state_set mode "$SIGAP_MODE"
    log_event "MODE_LOCK $SIGAP_MODE"
    info "Folder deploy ini dikunci ke mode $SIGAP_MODE."
  elif [[ "$locked" != "$SIGAP_MODE" ]]; then
    die "SIGAP_MODE=$SIGAP_MODE berbeda dengan mode terkunci folder ini ($locked). Bila disengaja: bash deploy/sigap.sh set-mode $SIGAP_MODE"
  fi
  check_uji
  # Uji BMKG tiruan mengirim ke SID di VPS uji, jadi penolakan ini dilonggarkan selama uji.
  if ! uji_active && [[ "$SIGAP_MODE" == "demo" && "$(env_get "$APP_ENV" SID_INTEGRATION_ENABLED | lower_value)" == "true" ]]; then
    die "Mode demo tidak boleh mengirim peringatan ke SID: isi SID_INTEGRATION_ENABLED=false di deploy/sigap.env."
  fi
  local simulation
  simulation="$(env_get "$APP_ENV" NOTIFICATION_SIMULATION_ENABLED | lower_value)"
  if [[ "$SIGAP_MODE" == "production" && ( "$simulation" == "true" || "$simulation" == "1" ) ]]; then
    die "Mode production tidak boleh mengaktifkan simulasi notifikasi: hapus NOTIFICATION_SIMULATION_ENABLED atau isi false (ADR-056)."
  fi
}

# ---------------------------------------------------------------------------
# Uji alur alert dengan BMKG tiruan (branch uji/bmkg-tiruan, tidak di-merge)
# ---------------------------------------------------------------------------
PRODUCTION_HOST="sigap-berdampak.widyatama.ac.id"

uji_active() { [[ -n "$(env_get "$APP_ENV" BMKG_TEWS_BASE_URL | tr -d '[:space:]')" ]]; }

check_uji() {
  uji_active || return 0
  local public_url
  public_url="$(env_get "$APP_ENV" SIGAP_PUBLIC_BASE_URL)"
  [[ "$public_url" != *"$PRODUCTION_HOST"* ]] \
    || die "BMKG_TEWS_BASE_URL terisi pada server dengan SIGAP_PUBLIC_BASE_URL produksi. BMKG tiruan hanya untuk VPS uji."
  warn "SUMBER GEMPA: BMKG TIRUAN (BMKG_TEWS_BASE_URL terisi). Kosongkan setelah uji selesai."
}

cmd_set_mode() {
  local target="${1:-}" configured locked
  [[ "$target" == "demo" || "$target" == "production" ]] || die "Pakai: set-mode demo|production"
  require_file "$APP_ENV"
  configured="$(env_get "$APP_ENV" SIGAP_MODE | lower_value)"
  [[ "$configured" == "$target" ]] || die "Ubah dulu SIGAP_MODE=$target di deploy/sigap.env."
  locked="$(state_get mode)"
  [[ "$locked" != "$target" ]] || { info "Mode folder ini sudah $target."; return 0; }
  warn "Mode folder ini diubah dari ${locked:-<belum terkunci>} ke $target. Isi database tidak diubah."
  confirm "$target" "" || die "Dibatalkan."
  state_set mode "$target"
  log_event "SET_MODE $target previous=${locked:-none}"
  info "Mode folder ini: $target."
}

log_event() {
  mkdir -p "$STATE_DIR"
  echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$DEPLOY_LOG"
}

confirm() {
  local word="$1" prompt="$2" answer
  read -r -p "$prompt Ketik '$word' untuk melanjutkan: " answer
  [[ "$answer" == "$word" ]]
}

# SIGAP_IMAGE_TAG di environment shell menimpa nilai dari --env-file compose.env.
compose_raw() {
  docker compose --project-directory "$DEPLOY_DIR" -f "$COMPOSE_FILE" --env-file "$COMPOSE_ENV" "$@"
}

# Non-interaktif: stdin dari /dev/null agar `compose run/exec` tidak memakan input
# yang ditujukan ke konfirmasi ("ya"/"restore") berikutnya.
compose() {
  compose_raw "$@" < /dev/null
}

# ---------------------------------------------------------------------------
# Tag & mode DB
# ---------------------------------------------------------------------------

DB_MODE=""

valid_tag() {
  [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$ && "$1" != "latest" ]]
}

# Tag aktif: .state/current_tag, atau tag awal compose.env bila belum pernah jalan.
use_tag() {
  local tag="${1:-}"
  [[ -n "$tag" ]] || tag="$(state_get current_tag)"
  [[ -n "$tag" ]] || tag="$(env_get "$COMPOSE_ENV" SIGAP_IMAGE_TAG)"
  [[ -n "$tag" ]] || die "Tag image belum ditentukan (SIGAP_IMAGE_TAG di compose.env kosong)."
  valid_tag "$tag" || die "Tag image tidak valid atau 'latest'."
  export SIGAP_IMAGE_TAG="$tag"
}

load_db_mode() {
  DB_MODE="$(state_get db_mode)"
  DB_MODE="${DB_MODE:-local}"
  [[ "$DB_MODE" == "local" || "$DB_MODE" == "external" ]] || die "Isi .state/db_mode tidak valid (harus local atau external)."
}

apply_db_mode() {
  if [[ "$DB_MODE" == "local" ]]; then
    export COMPOSE_PROFILES="localdb"
    export SIGAP_DB_ENV_FILE=""
  else
    export COMPOSE_PROFILES=""
    export SIGAP_DB_ENV_FILE="sigap.external.env"
  fi
}

require_local_db() {
  [[ "$DB_MODE" == "local" ]] || die "Perintah ini hanya untuk mode DB local (DB external dikelola di luar compose)."
}

# ---------------------------------------------------------------------------
# Validasi (pesan hanya menyebut NAMA variabel, tidak pernah nilainya)
# ---------------------------------------------------------------------------

require_docker() {
  command -v docker >/dev/null 2>&1 || die "docker tidak ditemukan."
  docker compose version >/dev/null 2>&1 || die "plugin docker compose tidak ditemukan."
  local version major minor
  version="$(docker compose version --short 2>/dev/null | sed 's/^v//')"
  major="${version%%.*}"
  minor="$(echo "$version" | cut -d. -f2)"
  if [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ ]] && (( major < 2 || (major == 2 && minor < 20) )); then
    die "docker compose >= 2.20 dibutuhkan (depends_on.required, env_file.required)."
  fi
}

require_file() {
  [[ -f "$1" ]] || die "File $(basename "$1") belum ada. Salin dari $(basename "$1").example lalu isi."
}

check_permissions() {
  local file="$1" mode
  mode="$(stat -c '%a' "$file" 2>/dev/null || echo "")"
  if [[ -n "$mode" && "$mode" != "600" && "$mode" != "400" ]]; then
    warn "$(basename "$file") ber-izin $mode; disarankan chmod 600 (berisi secret)."
  fi
}

check_placeholders() {
  local file="$1" names
  names="$(grep -E '^[A-Za-z_][A-Za-z0-9_]*=.*<[^>]+>' "$file" | cut -d= -f1 | sort -u | tr '\n' ' ' || true)"
  [[ -z "$names" ]] || die "$(basename "$file") masih berisi placeholder <...> pada: ${names}"
}

# Mode local: DATABASE_URL harus menunjuk service `db` dengan kredensial yang sama
# dengan POSTGRES_*, dan tanpa sslmode (sslmode di URL menimpa DB_SSL).
check_local_db() {
  local url re user pass host db query
  url="$(env_get "$APP_ENV" DATABASE_URL)"
  re='^postgres(ql)?://([^:@/]+):([^@/]+)@([^:/?]+)(:[0-9]+)?/([^?]+)(\?(.*))?$'
  [[ "$url" =~ $re ]] || die "DATABASE_URL di sigap.env bukan format postgresql://user:password@host:port/db."
  user="${BASH_REMATCH[2]}"; pass="${BASH_REMATCH[3]}"; host="${BASH_REMATCH[4]}"
  db="${BASH_REMATCH[6]}"; query="${BASH_REMATCH[8]}"
  [[ "$host" == "db" ]] || die "Host DATABASE_URL harus 'db' (nama service) pada mode local."
  [[ "$user" == "$(env_get "$APP_ENV" POSTGRES_USER)" ]] || die "User di DATABASE_URL tidak sama dengan POSTGRES_USER."
  [[ "$pass" == "$(env_get "$APP_ENV" POSTGRES_PASSWORD)" ]] || die "Password di DATABASE_URL tidak sama dengan POSTGRES_PASSWORD."
  [[ "$db" == "$(env_get "$APP_ENV" POSTGRES_DB)" ]] || die "Nama DB di DATABASE_URL tidak sama dengan POSTGRES_DB."
  [[ "$query" != *sslmode=* ]] || die "Hapus sslmode dari DATABASE_URL; atur lewat DB_SSL."
  [[ "$(env_get "$APP_ENV" DIRECT_URL)" == "$url" ]] || die "DIRECT_URL harus sama dengan DATABASE_URL pada mode local."
}

check_external_db() {
  local name url
  [[ -n "$(env_get "$EXTERNAL_ENV" DATABASE_URL)" ]] || die "DATABASE_URL kosong di sigap.external.env."
  for name in DATABASE_URL DIRECT_URL; do
    url="$(env_get "$EXTERNAL_ENV" "$name")"
    [[ "$url" != *sslmode=* ]] || die "Hapus sslmode dari ${name} di sigap.external.env; atur lewat DB_SSL."
  done
}

# Untuk `build`/operasi baca, env runtime cukup ada (compose butuh file env_file);
# placeholder dan konsistensi DB baru wajib sebelum container dijalankan.
preflight() {
  local stage="${1:-run}"
  require_docker
  require_file "$COMPOSE_ENV"
  require_file "$APP_ENV"
  check_placeholders "$COMPOSE_ENV"
  load_mode
  apply_db_mode
  if uji_active; then
    export COMPOSE_PROFILES="${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}uji"
  fi
  [[ "$stage" == "build" ]] && return 0

  check_permissions "$COMPOSE_ENV"
  check_permissions "$APP_ENV"
  check_placeholders "$APP_ENV"
  if [[ "$DB_MODE" == "local" ]]; then
    check_local_db
  else
    require_file "$EXTERNAL_ENV"
    check_permissions "$EXTERNAL_ENV"
    check_placeholders "$EXTERNAL_ENV"
    check_external_db
  fi
}

# ---------------------------------------------------------------------------
# HTTP check
# ---------------------------------------------------------------------------

base_url() {
  local bind port
  bind="$(env_get "$COMPOSE_ENV" SIGAP_HTTP_BIND)"; port="$(env_get "$COMPOSE_ENV" SIGAP_HTTP_PORT)"
  [[ -z "$bind" || "$bind" == "0.0.0.0" ]] && bind="127.0.0.1"
  echo "http://${bind}:${port:-8200}"
}

# Cetak "OK|FAIL <kode> <path>"; kembalikan 1 bila kode bukan yang diharapkan.
probe() {
  local path="$1" expected="${2:-200}" code
  # curl sudah mencetak 000 bila koneksi gagal.
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$(base_url)$path")" || true
  if [[ "$code" == "$expected" ]]; then
    echo "  OK   $code $path"
  else
    echo "  FAIL $code $path (diharapkan $expected)"
    return 1
  fi
}

cmd_health() {
  command -v curl >/dev/null 2>&1 || die "curl tidak ditemukan."
  info "Health check $(base_url)"
  local failed=0
  probe /api/healthz || failed=1
  probe /api/readyz || failed=1
  return "$failed"
}

cmd_smoke() {
  local failed=0 path
  cmd_health || failed=1
  info "Smoke test endpoint publik & SPA"
  for path in / /admin/login /api/public/weather/current /api/public/earthquakes/latest \
    /api/public/tsunami /api/public/emergency-contacts /api/public/evacuation-points; do
    probe "$path" || failed=1
  done
  if (( failed == 0 )); then
    info "Smoke test lulus."
  else
    warn "Smoke test ada yang gagal."
  fi
  return "$failed"
}

# ---------------------------------------------------------------------------
# Migrasi & backup
# ---------------------------------------------------------------------------

# Mode local: pastikan container db hidup sebelum membaca/menjalankan migrasi.
# (Menyebut service db secara eksplisit mengaktifkan profilnya, jadi jangan di mode external.)
ensure_db_up() {
  [[ "$DB_MODE" == "local" ]] || return 0
  compose up -d --wait db >/dev/null 2>&1 || die "Container db tidak bisa dijalankan. Lihat: logs db"
}

# Cetak status migrasi (memakai image migrate dengan tag aktif); 0 = ada yang pending.
has_pending_migrations() {
  local out
  out="$(compose run --rm --no-deps migrate npx prisma migrate status 2>&1 || true)"
  echo "$out" | grep -E "migrations? found|not yet been applied|up to date|^[0-9]{14}_" || true
  if echo "$out" | grep -q "Database schema is up to date"; then
    return 1
  fi
  echo "$out" | grep -q "not yet been applied" || die "Status migrasi tidak bisa dibaca (DB belum siap?). Lihat: logs db"
}

# Sebelum migrasi: mode local di-backup otomatis; mode external tidak bisa di-backup
# dari sini, jadi operator wajib memastikan backup milik pengelola DB sudah ada.
backup_before_migration() {
  local label="$1"
  if [[ "$DB_MODE" == "local" ]]; then
    cmd_backup "$label"
  else
    warn "Mode DB external: backup TIDAK dibuat oleh skrip ini. Pastikan backup DB terbaru dari pengelola DB sudah ada sebelum melanjutkan."
  fi
}

run_migrate() {
  ensure_db_up
  if ! has_pending_migrations; then
    info "Tidak ada migrasi pending."
    return 0
  fi
  backup_before_migration "pre-migrate"
  confirm "ya" "Migrasi di atas akan dijalankan ke DB (tidak bisa dibatalkan otomatis)." || die "Migrasi dibatalkan."
  compose run --rm migrate
  log_event "MIGRATE tag=$SIGAP_IMAGE_TAG"
}

# Seed data awal memakai image migrate (sudah berisi tsx dan prisma/seed.ts).
# SEED_ADMIN_EMAIL dan SEED_ADMIN_PASSWORD diteruskan dari shell bila di-set; SIGAP_MODE dari sigap.env.
# Output seed tidak ditulis ke deploy.log karena bisa memuat password admin.
cmd_seed() {
  ensure_db_up
  if has_pending_migrations; then
    die "Ada migrasi pending. Jalankan 'migrate' atau 'deploy <tag> --migrate' lebih dulu."
  fi
  if [[ "$SIGAP_MODE" == "demo" ]]; then
    info "Seed mode DEMO: role, permission, admin, perangkat, data inti desa contoh, dan data contoh gempa dan alert."
  else
    info "Seed mode PRODUCTION: role, permission, admin, dan perangkat. Data inti desa diisi lewat panel admin."
  fi
  confirm "$SIGAP_MODE" "Data yang sudah ada tidak ditimpa." || die "Dibatalkan."
  # Notifikasi update npm dimatikan agar tidak menutupi kotak kredensial di akhir output.
  compose run --rm --no-deps -e NPM_CONFIG_UPDATE_NOTIFIER=false \
    -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD -e "SIGAP_MODE=$SIGAP_MODE" \
    migrate npx tsx prisma/seed.ts
  log_event "SEED tag=$SIGAP_IMAGE_TAG mode=$SIGAP_MODE"
}

cmd_backup() {
  require_local_db
  local label="${1:-manual}" stamp file user db
  [[ "$label" =~ ^[A-Za-z0-9._-]+$ ]] || die "Label backup hanya boleh huruf, angka, titik, minus, garis bawah."
  user="$(env_get "$APP_ENV" POSTGRES_USER)"; db="$(env_get "$APP_ENV" POSTGRES_DB)"
  stamp="$(date '+%Y%m%d-%H%M%S')"
  mkdir -p "$BACKUP_DIR"
  file="$BACKUP_DIR/${label}-${stamp}.dump"
  info "Backup DB ke $(basename "$file")"
  compose exec -T db pg_dump -U "$user" -d "$db" -Fc > "$file" || { rm -f "$file"; die "pg_dump gagal."; }
  [[ -s "$file" ]] || { rm -f "$file"; die "File backup kosong."; }
  (cd "$BACKUP_DIR" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
  chmod 600 "$file" "$file.sha256" 2>/dev/null || true
  log_event "BACKUP file=$(basename "$file")"
  info "Backup selesai: deploy/backups/$(basename "$file")"
}

cmd_restore() {
  require_local_db
  local file="${1:-}" user db
  [[ -n "$file" && -f "$file" ]] || die "Pakai: restore <file.dump> (file harus ada)."
  [[ -f "$file.sha256" ]] || die "File $(basename "$file").sha256 tidak ada; restore hanya dari backup terverifikasi."
  (cd "$(dirname "$file")" && sha256sum -c --quiet "$(basename "$file").sha256") || die "Checksum tidak cocok."
  user="$(env_get "$APP_ENV" POSTGRES_USER)"; db="$(env_get "$APP_ENV" POSTGRES_DB)"
  warn "restore akan MENIMPA isi DB dengan $(basename "$file")."
  confirm "restore" "" || die "Dibatalkan."
  compose stop web backend
  compose_raw exec -T db pg_restore -U "$user" -d "$db" --clean --if-exists --no-owner --no-privileges < "$file"
  compose up -d --wait backend web
  log_event "RESTORE file=$(basename "$file")"
  cmd_smoke
}

# ---------------------------------------------------------------------------
# Deploy & rollback
# ---------------------------------------------------------------------------

start_stack() {
  compose up -d --wait --wait-timeout 300 --remove-orphans
}

# Image yang dibangun dari repo (compose.reference.yml). Deploy ulang tag yang sedang
# berjalan menimpa nama image ini, jadi image lama disimpan dulu dengan tag cadangan.
SIGAP_IMAGES=(sigap-migrate sigap-backend sigap-web)
backup_tag_of() { echo "$1-sebelum"; }

# Simpan image <tag> yang ada sebagai <tag>-sebelum; 0 bila backend dan web tersimpan.
backup_images() {
  local tag="$1" backup image
  backup="$(backup_tag_of "$tag")"
  valid_tag "$backup" || { warn "Tag $tag terlalu panjang untuk tag cadangan; deploy ulang tanpa titik rollback."; return 1; }
  for image in "${SIGAP_IMAGES[@]}"; do
    docker image rm "$image:$backup" >/dev/null 2>&1 || true
    if docker image inspect "$image:$tag" >/dev/null 2>&1; then
      docker tag "$image:$tag" "$image:$backup"
    fi
  done
  docker image inspect "sigap-backend:$backup" "sigap-web:$backup" >/dev/null 2>&1 || {
    warn "Image $tag yang berjalan tidak lengkap; deploy ulang tanpa titik rollback."
    return 1
  }
  info "Image $tag yang berjalan disimpan sebagai $backup untuk rollback."
  log_event "BACKUP IMAGE tag=$tag as=$backup"
}

# Kembalikan nama <tag> ke image cadangan <tag>-sebelum.
restore_images() {
  local tag="$1" backup image
  backup="$(backup_tag_of "$tag")"
  for image in "${SIGAP_IMAGES[@]}"; do
    if docker image inspect "$image:$backup" >/dev/null 2>&1; then
      docker tag "$image:$backup" "$image:$tag"
    fi
  done
}

cmd_deploy() {
  local tag="" migrate=0 build=1 previous rollback_tag rollback_label backed_up=0
  while (($#)); do
    case "$1" in
      --migrate) migrate=1 ;;
      --no-build) build=0 ;;
      -*) die "Opsi tidak dikenal untuk deploy: $1" ;;
      *) [[ -z "$tag" ]] || die "Hanya satu tag."; tag="$1" ;;
    esac
    shift
  done
  [[ -n "$tag" ]] || die "Pakai: deploy <tag> [--migrate] [--no-build]"
  valid_tag "$tag" || die "Tag image tidak valid atau 'latest'."

  previous="$(state_get current_tag)"
  use_tag "$tag"
  preflight
  info "MODE: ${SIGAP_MODE^^}"

  if (( build )); then
    if [[ "$(git -C "$REPO_DIR" describe --tags --exact-match 2>/dev/null || true)" != "$tag" ]]; then
      warn "Checkout saat ini bukan git tag '$tag'; image dibangun dari kode yang ter-checkout."
    fi
    if [[ "$previous" == "$tag" ]] && backup_images "$tag"; then
      backed_up=1
    fi
    info "Build image tag $tag"
    compose build
  fi

  ensure_db_up
  if has_pending_migrations; then
    (( migrate )) || die "Ada migrasi pending. Ulangi dengan --migrate (DB akan di-backup dulu)."
    backup_before_migration "pre-$tag"
    confirm "ya" "Migrasi di atas akan dijalankan dengan image $tag." || die "Deploy dibatalkan sebelum migrasi; stack lama tetap berjalan."
    compose run --rm migrate || die "Migrasi gagal; stack lama tetap berjalan."
    log_event "MIGRATE tag=$tag"
  fi

  info "Menjalankan stack tag $tag (sebelumnya: ${previous:-<tidak ada>})"
  if start_stack && cmd_smoke; then
    [[ -n "$previous" && "$previous" != "$tag" ]] && state_set previous_tag "$previous"
    state_set current_tag "$tag"
    log_event "DEPLOY OK tag=$tag previous=${previous:-none} db_mode=$DB_MODE"
    info "DEPLOY OK ($tag)"
    return 0
  fi

  log_event "DEPLOY FAIL tag=$tag"
  # Deploy ulang tag yang sama kembali ke image cadangan dengan nama tag yang sama.
  rollback_tag="$previous" rollback_label="$previous"
  if (( backed_up )); then
    restore_images "$tag"
    rollback_tag="$tag" rollback_label="image $tag sebelumnya"
  elif [[ "$previous" == "$tag" ]]; then
    rollback_tag=""
  fi
  if [[ -z "$rollback_tag" ]]; then
    warn "Tidak ada tag sebelumnya untuk rollback."
    exit 2
  fi
  warn "Deploy $tag gagal; rollback ke $rollback_label (image saja; skema DB tidak dikembalikan)."
  export SIGAP_IMAGE_TAG="$rollback_tag"
  if start_stack && cmd_smoke; then
    log_event "ROLLBACK OK tag=$rollback_tag"
    warn "Rollback ke $rollback_label berhasil. Bila $tag sempat menjalankan migrasi, pertimbangkan restore backup pre-$tag."
    exit 1
  fi
  log_event "ROLLBACK FAIL tag=$rollback_tag"
  warn "Rollback ke $rollback_label juga gagal. Periksa: bash deploy/sigap.sh logs"
  exit 2
}

cmd_up() {
  if [[ "${1:-}" == "--db" ]]; then
    [[ "${2:-}" == "local" || "${2:-}" == "external" ]] || die "Pakai: up --db local|external"
    state_set db_mode "$2"
    DB_MODE="$2"
  elif [[ -n "${1:-}" ]]; then
    die "Argumen tidak dikenal untuk up: $1"
  fi
  use_tag
  preflight
  # Service migrate selalu ikut `up`; tolak bila ada migrasi pending agar migrasi
  # hanya berjalan lewat jalur yang membuat backup dan meminta konfirmasi.
  ensure_db_up
  if has_pending_migrations; then
    die "Ada migrasi pending. Jalankan 'deploy <tag> --migrate' atau 'migrate' lebih dulu."
  fi
  info "Menjalankan stack (mode DB: $DB_MODE, tag: $SIGAP_IMAGE_TAG)"
  start_stack
  state_set current_tag "$SIGAP_IMAGE_TAG"
  log_event "UP tag=$SIGAP_IMAGE_TAG db_mode=$DB_MODE"
  compose ps
}

cmd_status() {
  echo "MODE          : ${SIGAP_MODE^^}"
  echo "Tag aktif     : $(state_get current_tag || true)"
  echo "Tag sebelumnya: $(state_get previous_tag || true)"
  echo "Mode DB       : $DB_MODE"
  if uji_active; then
    echo "Sumber gempa  : BMKG TIRUAN (uji)"
  else
    echo "Sumber gempa  : BMKG asli"
  fi
  compose ps --format 'table {{.Name}}\t{{.Image}}\t{{.Status}}'
  [[ -f "$DEPLOY_LOG" ]] && { echo "--- deploy.log (10 terakhir)"; tail -n 10 "$DEPLOY_LOG"; }
  return 0
}

# Mengosongkan riwayat masa uji: alert simulasi tersimpan dengan sumber BMKG sehingga tidak
# dapat dipilah. Backend dihentikan selama penghapusan karena menyimpan alert dan notifikasi
# terakhir di memori (aturan rentetan dan notifikasi kembali aman).
cmd_clear_history() {
  require_local_db
  local user db counts
  user="$(env_get "$APP_ENV" POSTGRES_USER)"; db="$(env_get "$APP_ENV" POSTGRES_DB)"
  counts="$(compose exec -T db psql -U "$user" -d "$db" -Atc \
    "SELECT (SELECT count(*) FROM alerts) || ' alert, ' || (SELECT count(*) FROM notification_logs) || ' log notifikasi, ' || (SELECT count(*) FROM devices WHERE \"deviceCode\" = 'ESP32-01') || ' perangkat ESP32-01'")" \
    || die "Gagal membaca jumlah data."
  warn "clear-history akan MENGHAPUS permanen: $counts."
  confirm "kosongkan" "" || die "Dibatalkan."
  if [[ "$SIGAP_MODE" == "production" ]]; then
    confirm "production" "Ini database PRODUCTION." || die "Dibatalkan."
  fi
  compose stop web backend
  compose_raw exec -T db psql -v ON_ERROR_STOP=1 -U "$user" -d "$db" <<'SQL' || { compose up -d --wait backend web; die "Penghapusan gagal; data tidak berubah."; }
BEGIN;
DELETE FROM notification_logs;
DELETE FROM alerts;
DELETE FROM devices WHERE "deviceCode" = 'ESP32-01';
COMMIT;
SQL
  compose up -d --wait backend web
  log_event "CLEAR_HISTORY $counts"
  cmd_smoke
}

kendali_tiruan() {
  compose exec -T bmkg-tiruan node kendali.mjs "$@" \
    || die "Perintah BMKG tiruan gagal. Container berjalan? Lihat: status / logs bmkg-tiruan"
}

cmd_picu() {
  local secret code
  secret="$(env_get "$APP_ENV" CRON_SECRET)"
  [[ -n "$secret" ]] || die "CRON_SECRET kosong di sigap.env."
  # Header dibaca curl dari stdin agar secret tidak tampil di daftar proses.
  code="$(printf 'x-cron-secret: %s\n' "$secret" | curl -s -o /dev/null -w '%{http_code}' --max-time 60 \
    -H @- -X POST "$(base_url)/api/public/internal/run-scheduler")" || true
  case "$code" in
    200) info "Siklus scheduler selesai. Feed di-cache backend 30 detik: bila gempa baru belum tertangkap, ulangi sebentar lagi." ;;
    409) warn "Siklus lain sedang berjalan (409); hasilnya akan terlihat sebentar lagi." ;;
    *) die "run-scheduler membalas HTTP $code." ;;
  esac
}

cmd_periksa() {
  kendali_tiruan periksa
  if [[ "$DB_MODE" == "local" ]]; then
    local user db
    user="$(env_get "$APP_ENV" POSTGRES_USER)"; db="$(env_get "$APP_ENV" POSTGRES_DB)"
    echo "--- 5 alert terakhir (WIB)"
    compose exec -T db psql -U "$user" -d "$db" -P pager=off -c \
      "SELECT to_char((\"createdAt\" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'DD Mon HH24:MI:SS') AS dibuat, level, source, episode_event_count AS jml_gempa, reference_magnitude AS mag_acuan, left(description, 70) AS deskripsi FROM alerts ORDER BY \"createdAt\" DESC LIMIT 5" \
      || warn "Gagal membaca tabel alerts."
    echo "--- 5 log notifikasi terakhir (WIB)"
    compose exec -T db psql -U "$user" -d "$db" -P pager=off -c \
      "SELECT to_char((created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta', 'DD Mon HH24:MI:SS') AS dikirim, level, left(title, 60) AS judul, triggered_by, sent_count || '/' || total_subscribers AS terkirim FROM notification_logs ORDER BY created_at DESC LIMIT 5" \
      || warn "Gagal membaca tabel notification_logs."
  else
    info "Mode DB external: tabel alerts dan notification_logs tidak dibaca dari sini."
  fi
  echo "--- Log scheduler dan SID (10 menit terakhir, 15 baris)"
  compose logs --no-log-prefix --since 10m backend 2>/dev/null | grep -E "AlertScheduler|SID" | tail -n 15 || true
}

cmd_bmkg_tiruan() {
  local sub="${1:-}"
  shift || true
  if [[ "$sub" == "berhenti" ]]; then
    compose --profile uji rm -s -f bmkg-tiruan
    log_event "BMKG_TIRUAN berhenti"
    return 0
  fi
  uji_active || die "BMKG_TEWS_BASE_URL kosong di sigap.env; BMKG tiruan tidak aktif."
  case "$sub" in
    terbit|revisi|gangguan|kosongkan)
      kendali_tiruan "$sub" "$@"
      log_event "BMKG_TIRUAN $sub $*" ;;
    daftar) kendali_tiruan daftar ;;
    picu) cmd_picu ;;
    periksa) cmd_periksa ;;
    *) die "Pakai: bmkg-tiruan daftar|terbit|revisi|gangguan|kosongkan|picu|periksa|berhenti (lihat help)" ;;
  esac
}

cmd_reset() {
  require_local_db
  [[ "$SIGAP_MODE" != "production" ]] || die "reset ditolak pada mode production (database warga). Gunakan backup/restore."
  warn "reset akan MENGHAPUS semua container DAN volume DB (data hilang permanen)."
  confirm "reset" "" || die "Dibatalkan."
  compose down -v --remove-orphans
  rm -f "$STATE_DIR/current_tag" "$STATE_DIR/previous_tag"
  log_event "RESET"
  info "Stack dan volume dihapus."
}

main() {
  local command="${1:-help}"
  shift || true
  load_db_mode

  case "$command" in
    deploy)  cmd_deploy "$@" ;;
    up)      cmd_up "$@" ;;
    build)   use_tag; preflight build; compose build "$@" ;;
    down)    use_tag; preflight build; compose down ;;
    restart) use_tag; preflight; compose restart "$@" ;;
    logs)    use_tag; preflight build; compose logs -f --tail=200 "$@" ;;
    status)  use_tag; preflight build; cmd_status ;;
    migrate) use_tag; preflight; run_migrate ;;
    seed)    use_tag; preflight; cmd_seed ;;
    health)  require_file "$COMPOSE_ENV"; cmd_health ;;
    smoke)   require_file "$COMPOSE_ENV"; cmd_smoke ;;
    shell)
      [[ -n "${1:-}" ]] || die "Pakai: shell <service>"
      use_tag; preflight build; compose_raw exec "$1" sh ;;
    backup)  use_tag; preflight; cmd_backup "$@" ;;
    restore) use_tag; preflight; cmd_restore "$@" ;;
    reset)   use_tag; preflight build; cmd_reset ;;
    set-mode) cmd_set_mode "$@" ;;
    clear-history) use_tag; preflight; cmd_clear_history ;;
    bmkg-tiruan) use_tag; preflight; cmd_bmkg_tiruan "$@" ;;
    help|-h|--help) usage ;;
    *) usage; die "Perintah tidak dikenal: $command" ;;
  esac
}

main "$@"
