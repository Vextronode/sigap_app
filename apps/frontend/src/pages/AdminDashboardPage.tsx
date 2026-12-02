import { useState, useEffect } from "react";
import {
  TriangleAlert,
  RefreshCw,
  Clock,
  User,
  Zap,
} from "lucide-react";
import { GrUserAdmin } from "react-icons/gr";
import { MdNotificationsActive, MdNotificationsOff } from "react-icons/md";

import { SectionHeader } from "../components/common/SectionHeader";
import { EarthquakeCard } from "../features/dashboard/components/EarthquakeCard";
import { TsunamiCard } from "../features/dashboard/components/TsunamiCard";
import { WeatherSection } from "../features/dashboard/components/WeatherSection";
import { SystemConnectivitySection } from "../features/admin/components/SystemConnectivitySection";
import { AdminKpiMetrics } from "../features/admin/components/AdminKpiMetrics";
import { ActiveIncidentBar } from "../features/admin/components/ActiveIncidentBar";
import { AdminQuickActionsPanel } from "../features/admin/components/AdminQuickActionsPanel";
import { SchedulerWarningBar } from "../features/admin/components/SchedulerWarningBar";
import { SimulationModal } from "../features/admin/components/SimulationModal";

import { useCurrentAlert } from "../features/dashboard/hooks/useCurrentAlert";
import { usePangandaranEarthquake } from "../features/dashboard/hooks/usePangandaranEarthquake";
import { usePangandaranHistory } from "../features/dashboard/hooks/usePangandaranHistory";
import { useTsunamiStatus } from "../features/dashboard/hooks/useTsunamiStatus";
import { useWeather } from "../features/dashboard/hooks/useWeather";
import { useForecast } from "../features/dashboard/hooks/useForecast";
import { useDeviceStatus } from "../features/dashboard/hooks/useDeviceStatus";
import { usePushSubscribers } from "../features/admin/hooks/usePushSubscribers";
import { useSimulationStatus } from "../features/admin/hooks/useSimulationStatus";
import { useAlertStats } from "../features/alerts/hooks/useAlertVerification";
import { useAuthStore } from "../stores/authStore";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { cn } from "../utils/cn";
import { getAlertMeta } from "../utils/status";

const STATUS_TONE_CLASSES = {
  safe: { dot: "bg-emerald-500", ping: "bg-emerald-400", text: "text-emerald-700 dark:text-emerald-400" },
  warning: { dot: "bg-yellow-500", ping: "bg-yellow-400", text: "text-yellow-700 dark:text-yellow-400" },
  orange: { dot: "bg-orange-500", ping: "bg-orange-400", text: "text-orange-700 dark:text-orange-400" },
  danger: { dot: "bg-red-500", ping: "bg-red-400", text: "text-red-700 dark:text-red-400" },
  neutral: { dot: "bg-slate-500", ping: "bg-slate-400", text: "text-slate-600 dark:text-slate-400" },
};

export default function AdminDashboardPage() {
  useDocumentTitle("Command Center - SIGAP Desa Cibenda");

  const { user } = useAuthStore();
  const isOperator = user?.roles?.some((r) => r.toLowerCase().includes("operator")) ?? false;
  const isAdminRole = !isOperator;

  // Real-time queries
  const weatherQuery = useWeather();
  const forecastQuery = useForecast();
  const pangandaranEarthquakeQuery = usePangandaranEarthquake();
  const pangandaranHistoryQuery = usePangandaranHistory();
  const tsunamiQuery = useTsunamiStatus();
  const alertQuery = useCurrentAlert();
  const deviceStatusQuery = useDeviceStatus();
  const alertStatsQuery = useAlertStats();
  const subscribersQuery = usePushSubscribers();
  const [isSimulationOpen, setIsSimulationOpen] = useState(false);
  const simulationStatusQuery = useSimulationStatus();
  // Nonaktif selama status belum termuat, bila server tidak mengaktifkannya, atau bukan admin.
  const simulationUnavailableReason = !simulationStatusQuery.data?.enabled
    ? "Simulasi tidak aktif di server ini"
    : !isAdminRole
      ? "Hanya Administrator yang dapat menjalankan simulasi"
      : null;

  // Digital live clock WIB
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleRefreshAll = async () => {
    await Promise.all([
      weatherQuery.refetch(),
      forecastQuery.refetch(),
      pangandaranEarthquakeQuery.refetch(),
      pangandaranHistoryQuery.refetch(),
      tsunamiQuery.refetch(),
      alertQuery.refetch(),
      deviceStatusQuery.refetch(),
      alertStatsQuery.refetch(),
      subscribersQuery.refetch(),
    ]);
  };

  const isRefreshing = [
    weatherQuery.isFetching,
    forecastQuery.isFetching,
    pangandaranEarthquakeQuery.isFetching,
    tsunamiQuery.isFetching,
    alertQuery.isFetching,
    alertStatsQuery.isFetching,
  ].some(Boolean);

  // Sumber dan aturan sama dengan banner warga: saat gagal memuat, level terakhir tidak dipakai.
  const statusMeta = getAlertMeta(alertQuery.isError ? null : alertQuery.data);
  const statusTone = STATUS_TONE_CLASSES[statusMeta.tone];

  const formattedTimeWib = currentTime.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  });

  const formattedDateWib = currentTime.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  return (
    <div className="w-full space-y-6 pb-12">
      {/* 1. Header Command Center Operasional */}
      <header className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {alertQuery.isLoading ? (
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[color:var(--text-muted)]">
                  Memuat status...
                </span>
              ) : (
                <>
                  <span className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0">
                    <span className={cn("animate-ping absolute inline-flex h-full w-full rounded-full opacity-75", statusTone.ping)} />
                    <span className={cn("relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5", statusTone.dot)} />
                  </span>
                  <span className={cn("text-[10px] sm:text-[11px] font-bold uppercase tracking-wider", statusTone.text)}>
                    Status: {statusMeta.label}
                  </span>
                </>
              )}
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">•</span>
              <span className="text-[10px] sm:text-[11px] font-mono font-medium text-[color:var(--text-muted)]">
                Desa Cibenda, Kab. Pangandaran
              </span>
            </div>

            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-[color:var(--text)] mt-1">
              Command Center SIGAP
            </h1>
            <p className="text-xs sm:text-sm text-[color:var(--text-muted)] mt-0.5">
              Pusat Kendali Operasional Kebencanaan & Telemetri Gempa
            </p>
          </div>

          {/* Jam Digital WIB, Profil Operator & Tombol Segarkan */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            {/* Jam Digital */}
            <div className="flex items-center justify-between sm:justify-start gap-2.5 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-muted)] px-3 py-2 shadow-2xs">
              <div className="flex items-center gap-2">
                <Clock size={15} className="text-[color:var(--primary)] shrink-0" />
                <span className="text-xs font-mono font-black tracking-wide text-[color:var(--text)]">
                  {formattedTimeWib} <span className="text-[10px] font-normal text-[color:var(--text-muted)]">WIB</span>
                </span>
              </div>
              <span className="text-[10px] text-[color:var(--text-muted)] font-medium">
                {formattedDateWib}
              </span>
            </div>

            {/* Operator Chip & Tombol Sinkronisasi */}
            <div className="flex items-center gap-2">
              <div
                className={cn(
                  "flex-1 sm:flex-initial flex items-center gap-2.5 rounded-xl border px-3 py-1.5 sm:py-2 shadow-2xs transition-colors min-w-0",
                  isAdminRole
                    ? "border-rose-500/30 bg-rose-500/10 dark:bg-rose-950/20"
                    : "border-blue-500/30 bg-blue-500/10 dark:bg-blue-950/20"
                )}
              >
                <div
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-lg border shrink-0",
                    isAdminRole
                      ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/30"
                      : "bg-blue-500/20 text-blue-600 dark:text-blue-400 border-blue-500/30"
                  )}
                >
                  {isAdminRole ? <GrUserAdmin className="w-3.5 h-3.5" /> : <User size={15} />}
                </div>
                <div className="text-left min-w-0 flex-1">
                  <p className="text-xs font-bold text-[color:var(--text)] truncate max-w-[120px] sm:max-w-[140px]">
                    {user?.name || user?.email || (isAdminRole ? "Administrator" : "Operator Posko")}
                  </p>
                  <span
                    className={cn(
                      "inline-block text-[9px] font-extrabold uppercase tracking-wider leading-none",
                      isAdminRole
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-blue-600 dark:text-blue-400"
                    )}
                  >
                    {isAdminRole ? "Administrator" : "Operator Posko"}
                  </span>
                </div>
              </div>

              {/* Tombol Segarkan Sistem */}
              <button
                type="button"
                onClick={handleRefreshAll}
                disabled={isRefreshing}
                className="flex h-10 w-10 sm:h-auto sm:w-auto sm:px-3 sm:py-2 items-center justify-center gap-1.5 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface)] text-xs font-bold text-[color:var(--text)] shadow-2xs hover:bg-[color:var(--surface-muted)] transition-all cursor-pointer shrink-0 disabled:opacity-50"
                title="Segarkan seluruh data BMKG, IoT, dan Riwayat Alert"
              >
                <RefreshCw
                  size={14}
                  className={isRefreshing ? "animate-spin text-[color:var(--primary)]" : "text-[color:var(--primary)]"}
                />
                <span className="hidden sm:inline">Sinkronisasi</span>
              </button>
            </div>
          </div>
        </div>

        {/* Tombol Simulasi Notifikasi Gempa (Kuning SIGAP) */}
        <div className="mt-4 pt-3.5 border-t border-[color:var(--border)]">
          {simulationUnavailableReason ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="w-full flex items-center justify-between p-3 sm:p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 text-left cursor-not-allowed"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 dark:bg-slate-800 border border-slate-300/70 dark:border-slate-700">
                  <MdNotificationsOff size={20} className="text-slate-400 dark:text-slate-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-slate-500 dark:text-slate-400 truncate">
                    Simulasi Notifikasi Gempa
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-500 truncate mt-0.5">
                    {simulationUnavailableReason}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 shrink-0 border border-slate-300 dark:border-slate-700 ml-2">
                Tidak Aktif
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsSimulationOpen(true)}
              className="w-full flex items-center justify-between p-3 sm:p-3.5 rounded-xl border border-amber-400/60 dark:border-amber-500/50 bg-gradient-to-r from-amber-400/15 via-amber-300/10 to-amber-500/5 dark:from-amber-950/40 dark:via-amber-900/20 dark:to-transparent hover:border-amber-500 hover:from-amber-400/25 hover:via-amber-300/15 transition-all duration-150 shadow-2xs hover:shadow-xs group text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-500/40 shadow-2xs">
                  <MdNotificationsActive size={20} className="text-amber-500 dark:text-amber-400 group-hover:scale-110 transition-transform" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 truncate group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">
                    Simulasi Notifikasi Gempa
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                    Uji coba notifikasi Gempa kepada pengguna ({subscribersQuery.data ?? 0} perangkat terhubung)
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider bg-amber-400 hover:bg-amber-500 active:bg-amber-600 dark:bg-amber-500 dark:hover:bg-amber-400 text-slate-950 shrink-0 shadow-2xs transition-colors border border-amber-300 dark:border-amber-400 ml-2">
                Simulasi
              </span>
            </button>
          )}
        </div>
      </header>

      {/* 2. Active Incident Bar (Kondisional: muncul saat ada insiden aktif) */}
      <ActiveIncidentBar
        alert={alertQuery.data ?? null}
        earthquake={pangandaranEarthquakeQuery.data ?? null}
      />

      {/* Peringatan saat scheduler alert tidak sehat (TK-04) */}
      <SchedulerWarningBar />

      {/* 3. 4 KPI Metrics Cards Command Center */}
      <AdminKpiMetrics
        alert={alertQuery.data ?? null}
        subscriberCount={subscribersQuery.data ?? 0}
        deviceStatus={deviceStatusQuery.data ?? null}
        alertStats={alertStatsQuery.data ?? null}
        isLoading={alertQuery.isLoading || subscribersQuery.isLoading}
      />

      {/* 4. Main Command Center Workspace (2 Kolom Desktop: 7 col kiri / 5 col kanan) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Kolom Kiri: Pemantauan Visual Telemetri (Col-span 7) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Monitoring Gempa Bumi & Shakemap */}
          <section aria-labelledby="earthquake-command">
            <SectionHeader
              id="earthquake-command"
              title="Monitoring Gempa Pangandaran & Shakemap"
              icon={<TriangleAlert size={20} />}
            />
            <div className="mt-2 space-y-4">
              <EarthquakeCard
                title="Info Gempa Pangandaran"
                earthquake={pangandaranEarthquakeQuery.data ?? null}
                isLoading={pangandaranEarthquakeQuery.isLoading}
                isError={pangandaranEarthquakeQuery.isError}
                historicalEarthquake={pangandaranHistoryQuery.data ?? null}
                showSourceLink={true}
              />

              <TsunamiCard
                tsunami={tsunamiQuery.data ?? null}
                isLoading={tsunamiQuery.isLoading}
                isError={tsunamiQuery.isError}
              />
            </div>
          </section>

          {/* Monitor Konektivitas Sistem */}
          <SystemConnectivitySection />
        </div>

        {/* Kolom Kanan: Panel Kendali Cepat Operator & Cuaca Desa (Col-span 5) */}
        <div className="space-y-6 lg:col-span-5">
          {/* Panel Akses Cepat Admin */}
          <section aria-labelledby="command-panel">
            <SectionHeader
              id="command-panel"
              title="Pintasan Cepat Admin"
              icon={<Zap size={20} />}
            />
            <div className="mt-2">
              <AdminQuickActionsPanel />
            </div>
          </section>

          {/* Kondisi Cuaca Balai Desa Cibenda & Prakiraan Cuaca 5 Hari */}
          <WeatherSection
            weather={weatherQuery.data ?? null}
            forecast={forecastQuery.data ?? []}
            isWeatherLoading={weatherQuery.isLoading}
            isWeatherError={weatherQuery.isError}
            isForecastLoading={forecastQuery.isLoading}
            isForecastError={forecastQuery.isError}
            showForecast={true}
            showSourceLink={true}
          />
        </div>
      </div>

      {/* Modal Simulasi Notifikasi Gempa */}
      {isSimulationOpen && (
      <SimulationModal
        isOpen={isSimulationOpen}
        onClose={() => setIsSimulationOpen(false)}
        subscriberCount={subscribersQuery.data ?? 0}
        initialCooldown={simulationStatusQuery.data?.retryAfterSeconds ?? 0}
        onSent={() => simulationStatusQuery.refetch()}
      />
      )}
    </div>
  );
}
