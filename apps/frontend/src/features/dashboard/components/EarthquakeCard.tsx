import { ExternalLink, History, Map } from "lucide-react";
import { IoIosArrowRoundBack, IoIosArrowRoundForward } from "react-icons/io";
import { useState, type ReactNode } from "react";
import { Badge } from "../../../components/ui/Badge";
import { Card } from "../../../components/ui/Card";
import { StaleDataNotice } from "../../../components/common/StaleDataNotice";
import { CardSkeleton, Skeleton } from "../../../components/ui/Skeleton";
import type { Earthquake } from "../../../types/dashboard";
import { cn } from "../../../utils/cn";
import { formatDateTime, getDaysAgoInfo, type DaysAgoTone } from "../../../utils/date";

const getDaysAgoBadgeClass = (tone: DaysAgoTone) => {
  switch (tone) {
    case "today":
      return "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800/50";
    case "recent":
      return "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800/50";
    case "past":
    default:
      return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/50 dark:text-slate-400 dark:border-slate-700/50";
  }
};

type EarthquakeCardProps = {
  title: string;
  earthquake: Earthquake | null;
  isLoading?: boolean;
  isError?: boolean;
  historicalEarthquake?: Earthquake | null;
  showSourceLink?: boolean;
  staleSince?: number;
};

const PANGANDARAN_FALLBACK_HISTORY: Earthquake = {
  magnitude: 4.2,
  depth: "19 km",
  location: "Pusat gempa berada di laut 75 km barat daya Kab.Pangandaran",
  coordinates: { latitude: -8.04, longitude: 107.9 },
  distanceToVillage: 83,
  felt: "II Pangandaran",
  potential: "Tidak berpotensi tsunami",
  tsunamiPotential: "TIDAK_BERPOTENSI",
  shakemap: "https://data.bmkg.go.id/DataMKG/TEWS/20260826204343.mmi.jpg",
  updatedAt: "2026-08-26T13:43:43.000Z",
};

type EarthquakeVariant = "indonesia" | "west-java" | "pangandaran";

const getVariant = (title: string): EarthquakeVariant => {
  if (title.toLowerCase().includes("jawa barat")) return "west-java";
  if (title.toLowerCase().includes("pangandaran")) return "pangandaran";
  return "indonesia";
};

const IndonesiaFlagIcon = () => (
  <img
    src="/assets/image/logo-indonesia.svg"
    alt="Bendera Indonesia"
    className="h-7 w-10 shrink-0 rounded-[3px] border border-slate-300/40 object-contain shadow-sm dark:border-slate-700/60"
  />
);

const JawaBaratIcon = () => (
  <img
    src="/assets/image/logo-jawabarat.svg"
    alt="Logo Jawa Barat"
    className="h-10 w-10 shrink-0 object-contain drop-shadow-sm"
  />
);

const PangandaranIcon = () => (
  <img
    src="/assets/image/logo-pangandaran.svg"
    alt="Logo Pangandaran"
    className="h-10 w-10 shrink-0 object-contain drop-shadow-sm"
  />
);

const variantConfig: Record<
  EarthquakeVariant,
  {
    renderCustomIcon: () => ReactNode;
    accentBorder: string;
    badgeTone: "safe" | "danger";
    badgeClassName: string;
    titleClassName: string;
    valueClassName: string;
    noteClassName: string;
    emptyTitle: string;
    emptyMessage: string;
  }
> = {
  indonesia: {
    renderCustomIcon: () => <IndonesiaFlagIcon />,
    accentBorder: "border-slate-200/60 dark:border-slate-800",
    badgeTone: "safe",
    badgeClassName: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    titleClassName: "text-foreground",
    valueClassName: "text-emerald-600 dark:text-emerald-400",
    noteClassName: "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400",
    emptyTitle: "Data Belum Tersedia",
    emptyMessage: "Informasi gempa Indonesia belum dapat ditampilkan saat ini.",
  },
  "west-java": {
    renderCustomIcon: () => <JawaBaratIcon />,
    accentBorder: "border-slate-200/60 dark:border-slate-800",
    badgeTone: "safe",
    badgeClassName: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    titleClassName: "text-foreground",
    valueClassName: "text-blue-600 dark:text-blue-400",
    noteClassName: "bg-blue-500/10 border-blue-500/20 text-blue-600 dark:text-blue-400",
    emptyTitle: "Data Belum Tersedia",
    emptyMessage: "Informasi gempa Jawa Barat belum tersedia saat ini.",
  },
  pangandaran: {
    renderCustomIcon: () => <PangandaranIcon />,
    accentBorder: "border-slate-200/60 dark:border-slate-800",
    badgeTone: "safe",
    badgeClassName: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    titleClassName: "text-foreground",
    valueClassName: "text-red-600 dark:text-red-400",
    noteClassName: "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400",
    emptyTitle: "Data Belum Tersedia",
    emptyMessage:
      "Tidak ada gempa yang berdampak ke wilayah sekitar Desa Cibenda pada data saat ini dari BMKG.",
  },
};

const formatDistance = (distance: number) => `± ${Math.abs(distance)} KM`;

type TsunamiBadge = { tone: "safe" | "danger"; text: string };

// Klasifikasi dari backend; teks Potensi yang belum terverifikasi tidak diberi badge.
const getTsunamiBadge = (
  potential: Earthquake["tsunamiPotential"]
): TsunamiBadge | null => {
  if (potential === "TIDAK_BERPOTENSI") {
    return { tone: "safe", text: "TIDAK BERPOTENSI TSUNAMI" };
  }
  if (potential === "BERPOTENSI") {
    return { tone: "danger", text: "BERPOTENSI TSUNAMI" };
  }
  return null;
};

type ShakemapImageProps = {
  url: string;
  alt: string;
};

const ShakemapImage = ({ url, alt }: ShakemapImageProps) => {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  return (
    <>
      <img
        src={url}
        alt={alt}
        className={cn(
          "h-full w-full object-contain p-2 transition-opacity duration-300",
          status === "loaded" ? "opacity-100" : "opacity-0"
        )}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
      />
      {status === "loading" && (
        <Skeleton className="absolute inset-0 h-full w-full !rounded-none" />
      )}
      {status === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
          <Map className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          {/* Gambar BMKG ditolak dimuat dari situs lain; arahkan warga ke situs BMKG */}
          <a
            href="https://www.bmkg.go.id/gempabumi/gempabumi-realtime"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-bold hover:underline"
            style={{ color: "var(--primary)" }}
          >
            <span>Lihat peta guncangan di situs BMKG</span>
            <ExternalLink size={13} className="shrink-0" aria-hidden="true" />
          </a>
        </div>
      )}
    </>
  );
};

export const EarthquakeCard = ({
  title,
  earthquake,
  isLoading = false,
  isError = false,
  historicalEarthquake,
  showSourceLink = false,
  staleSince,
}: EarthquakeCardProps) => {
  const [showHistory, setShowHistory] = useState(false);

  if (isLoading && !isError) return <CardSkeleton />;

  const variant = getVariant(title);
  const config = variantConfig[variant];

  // Mode riwayat interaktif eksklusif hanya untuk gempa Pangandaran
  const resolvedHistory =
    variant === "pangandaran"
      ? (historicalEarthquake ?? PANGANDARAN_FALLBACK_HISTORY)
      : null;
  const isHistoryActive =
    variant === "pangandaran" && showHistory && !!resolvedHistory;
  const displayEarthquake = isHistoryActive
    ? resolvedHistory
    : isError
    ? null
    : earthquake;
  const shakemapUrl = displayEarthquake?.shakemap;
  const tsunamiBadge =
    variant === "indonesia" ? null : getTsunamiBadge(displayEarthquake?.tsunamiPotential);
  const isDanger = tsunamiBadge?.tone === "danger";

  const cardBorderClass = isDanger ? "border-red-500/30" : config.accentBorder;
  const dataToneClass = isDanger ? "text-red-600 dark:text-red-400" : config.valueClassName;
  const noteToneClass = isDanger
    ? "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
    : config.noteClassName;

  const regionLabel = title.replace(/^Info Gempa\s*/i, "");

  const referenceEarthquake = displayEarthquake ?? resolvedHistory ?? earthquake;
  const daysAgoInfo = getDaysAgoInfo(referenceEarthquake?.updatedAt);

  if (!displayEarthquake) {
    return (
      <Card
        className={cn(
          "!p-0 overflow-hidden border border-[color:var(--border)] bg-card shadow-sm h-full flex flex-col",
          cardBorderClass
        )}
      >
        <div className="flex h-full min-h-[420px] flex-col justify-between">
          <div className="flex items-center justify-between gap-3 border-b border-[color:var(--border)] px-5 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                {config.renderCustomIcon()}
              </div>
              <div className="min-w-0">
                <p className={cn("text-base font-bold leading-tight", config.titleClassName)}>
                  Info Gempa
                </p>
                <p className="text-xs font-medium text-muted-foreground">
                  {regionLabel}
                </p>
              </div>
            </div>

            {daysAgoInfo && (
              <span
                className={cn(
                  "shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-2xs",
                  getDaysAgoBadgeClass(daysAgoInfo.tone)
                )}
              >
                {daysAgoInfo.text}
              </span>
            )}
          </div>

          <div className="flex flex-1 items-center justify-center px-6 py-8 text-center">
            <div className="max-w-[240px]">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-[color:var(--border)] bg-muted/50 text-muted-foreground">
                {config.renderCustomIcon()}
              </div>
              <h3 className="text-base font-semibold text-foreground">
                {isError ? "Data Belum Tersambung" : config.emptyTitle}
              </h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {isError
                  ? `Terjadi gangguan koneksi data saat memuat informasi gempa ${regionLabel}.`
                  : config.emptyMessage}
              </p>
            </div>
          </div>

          <div className={cn("border-t border-[color:var(--border)] px-4 py-3 text-center sm:px-5", showSourceLink ? "flex items-center justify-between gap-2" : "")}>
            {variant === "pangandaran" && resolvedHistory ? (
              <button
                type="button"
                onClick={() => setShowHistory(true)}
                className="group inline-flex items-center justify-center gap-1 text-xs sm:text-sm font-semibold text-blue-600 transition-colors hover:text-blue-700 hover:underline underline-offset-4 focus:outline-none focus:ring-2 focus:ring-blue-500/20 rounded-md py-1 px-1.5 touch-manipulation cursor-pointer dark:text-blue-400 dark:hover:text-blue-300"
              >
                <span>Lihat Gempa {regionLabel} Terakhir</span>
                <IoIosArrowRoundForward
                  size={20}
                  className="text-blue-600 transition-transform group-hover:translate-x-1 dark:text-blue-400"
                  aria-hidden="true"
                />
              </button>
            ) : (
              <span className="text-[11px] italic text-muted-foreground">
                Menunggu data BMKG untuk sinkronisasi otomatis...
              </span>
            )}
            {showSourceLink && (
              <a
                href="https://www.bmkg.go.id/gempabumi/gempabumi-realtime"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-[color:var(--primary)] hover:underline transition-colors shrink-0"
                style={{ color: "var(--primary)" }}
                title="Buka Data Gempa Real-time di Situs Resmi BMKG"
              >
                <span style={{ color: "var(--primary)" }}>Web BMKG</span>
                <ExternalLink size={13} className="shrink-0" style={{ color: "var(--primary)" }} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </Card>
    );
  }

  const formattedDate = formatDateTime(displayEarthquake.updatedAt);

  return (
    <Card
      className={cn(
        "!p-0 overflow-hidden border border-[color:var(--border)] bg-card shadow-sm h-full flex flex-col",
        cardBorderClass
      )}
    >
      <div className="flex h-full min-h-[420px] flex-col justify-between">
        {/* Banner informasi jika sedang menampilkan mode riwayat */}
        {isHistoryActive && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 sm:px-5 sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <History size={16} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="truncate">Menampilkan riwayat gempa {regionLabel} terakhir</span>
            </div>
            <span className="shrink-0 text-xs font-bold uppercase tracking-wider opacity-85">BMKG</span>
          </div>
        )}
        {variant === "pangandaran" && (
          <div className="relative h-[400px] sm:h-[460px] md:h-[500px] w-full shrink-0 overflow-hidden border-b border-[color:var(--border)] bg-muted/20 flex items-center justify-center">
            {shakemapUrl ? (
              <ShakemapImage
                key={shakemapUrl}
                url={shakemapUrl}
                alt={`Peta guncangan gempa ${displayEarthquake.location}`}
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
                <Map className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="text-xs font-medium text-muted-foreground">
                  Gambar Peta Lokasi Guncangan
                  <br />
                  Belum Tersedia Oleh BMKG
                </p>
              </div>
            )}
          </div>
        )}

        <div className="border-b border-[color:var(--border)] px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center">
                {config.renderCustomIcon()}
              </div>

              <div className="min-w-0">
                <p className={cn("text-base font-bold leading-tight", config.titleClassName)}>
                  Info Gempa
                </p>
                <p className="text-xs font-medium text-muted-foreground">
                  {regionLabel}
                </p>
              </div>
            </div>

            {daysAgoInfo && (
              <span
                className={cn(
                  "shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border shadow-2xs",
                  getDaysAgoBadgeClass(daysAgoInfo.tone)
                )}
              >
                {daysAgoInfo.text}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col px-5 pt-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)]">
                Magnitudo
              </span>
              <div className="mt-1 flex items-baseline gap-1">
                <strong className={cn("text-[2.5rem] font-extrabold leading-none", dataToneClass)}>
                  {displayEarthquake.magnitude}
                </strong>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)]">
                Kedalaman
              </span>
              <div className="mt-1 flex items-baseline justify-end gap-2">
                <strong className={cn("text-[1.65rem] font-extrabold leading-none", dataToneClass)}>
                  {displayEarthquake.depth}
                </strong>
              </div>
            </div>
          </div>

          <div className="mt-5">
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)]">
              Lokasi Pusat Gempa:
            </span>
            <p className="mt-2 text-sm font-semibold leading-6 text-foreground">
              {displayEarthquake.location}
            </p>
          </div>

          <div className={cn("mt-5 rounded-2xl border px-4 py-4", noteToneClass)}>
            <div className="grid grid-cols-[1fr_auto] items-center gap-4">
              <div>
                <p className="text-[13px] font-medium text-[color:var(--text-muted)]">
                  Jarak dari Desa Cibenda
                </p>
              </div>
              <div className="text-right">
                <div className={cn("text-base font-extrabold leading-none", dataToneClass)}>
                  {formatDistance(displayEarthquake.distanceToVillage)}
                </div>
              </div>
            </div>
          </div>

          {tsunamiBadge && (
            <Badge
              tone={tsunamiBadge.tone}
              className={cn(
                "mt-5 w-fit border px-3 py-1 text-[10px] font-semibold tracking-[0.18em]",
                config.badgeClassName,
                isDanger
                  ? "border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400"
                  : ""
              )}
            >
              {tsunamiBadge.text}
            </Badge>
          )}
        </div>

        {/* Sumber data dan waktu kejadian menempel di dasar kartu */}
        <div className="grid grid-cols-2 gap-4 px-5 pt-6 pb-5 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          <div>
            <div className="text-[color:var(--text-muted)]">Sumber Data</div>
            {showSourceLink ? (
              <a
                href="https://www.bmkg.go.id/gempabumi/gempabumi-realtime"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-[color:var(--primary)] hover:underline transition-colors"
                style={{ color: "var(--primary)" }}
                title="Buka Data Gempa Real-time di Situs Resmi BMKG"
              >
                <span style={{ color: "var(--primary)" }}>BMKG Real-time</span>
                <ExternalLink size={13} className="shrink-0" style={{ color: "var(--primary)" }} aria-hidden="true" />
              </a>
            ) : (
              <div className="mt-1 text-sm font-semibold uppercase tracking-normal text-foreground">
                BMKG
              </div>
            )}
          </div>
          <div className="text-right">
            <div className="text-[color:var(--text-muted)]">Terjadi</div>
            <div className="mt-1 text-right leading-4 normal-case tracking-normal">
              <p className="text-xs font-semibold leading-tight text-foreground">
                {formattedDate.time}
              </p>
              <p className="text-xs font-semibold leading-tight text-foreground">
                {formattedDate.date}
              </p>
            </div>
          </div>
        </div>

        {/* Footer info & link sumber / mode riwayat */}
        {showSourceLink ? (
          <div className="border-t border-[color:var(--border)] px-4 py-2.5 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between text-xs sm:px-5">
            {isHistoryActive ? (
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="group inline-flex items-center justify-center gap-1 text-xs sm:text-sm font-semibold text-blue-600 transition-colors hover:text-blue-700 hover:underline underline-offset-4 focus:outline-none focus:ring-2 focus:ring-blue-500/20 rounded-md py-1 px-1.5 touch-manipulation cursor-pointer dark:text-blue-400 dark:hover:text-blue-300"
              >
                <IoIosArrowRoundBack
                  size={20}
                  className="text-blue-600 transition-transform group-hover:-translate-x-1 dark:text-blue-400"
                  aria-hidden="true"
                />
                <span>Lihat Data Gempa Saat Ini</span>
              </button>
            ) : (
              <span className="text-[11px] font-medium text-muted-foreground">
                Sinkronisasi BMKG
              </span>
            )}
            <a
              href="https://www.bmkg.go.id/gempabumi/gempabumi-realtime"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-[color:var(--primary)] hover:underline transition-colors shrink-0"
              style={{ color: "var(--primary)" }}
              title="Lihat Data Gempa Real-time di Situs Resmi BMKG"
            >
              <span style={{ color: "var(--primary)" }}>Web BMKG</span>
              <ExternalLink size={13} className="shrink-0" style={{ color: "var(--primary)" }} aria-hidden="true" />
            </a>
          </div>
        ) : isHistoryActive ? (
          <div className="border-t border-[color:var(--border)] px-4 py-3 text-center sm:px-5">
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="group inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-blue-600 transition-colors hover:text-blue-700 hover:underline underline-offset-4 focus:outline-none focus:ring-2 focus:ring-blue-500/20 rounded-md py-1.5 px-2 touch-manipulation cursor-pointer dark:text-blue-400 dark:hover:text-blue-300"
            >
              <IoIosArrowRoundBack
                size={24}
                className="text-blue-600 transition-transform group-hover:-translate-x-1 dark:text-blue-400"
                aria-hidden="true"
              />
              <span>Lihat Data Gempa Saat Ini</span>
            </button>
          </div>
        ) : null}
      </div>
      <StaleDataNotice since={staleSince} />
    </Card>
  );
};