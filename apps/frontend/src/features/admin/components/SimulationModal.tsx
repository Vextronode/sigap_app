import React, { useState, useEffect, useCallback } from "react";
import {
  AlertCircle,
  X,
  Smartphone,
  Loader2,
  Radio,
} from "lucide-react";
import { MdNotificationsActive } from "react-icons/md";
import axios from "axios";
import { notificationService } from "../../../services/notificationService";

/** Jeda antar-simulasi, sama dengan batas backend (ADR-056). */
const SIMULATION_COOLDOWN_SECONDS = 60;

interface SimulationModalProps {
  isOpen: boolean;
  onClose: () => void;
  subscriberCount?: number;
  /** Sisa jeda dari server saat modal dibuka (detik); modal di-mount ulang setiap dibuka. */
  initialCooldown?: number;
  /** Dipanggil setelah simulasi terkirim, mis. untuk memuat ulang status simulasi. */
  onSent?: () => void;
}

export const SimulationModal: React.FC<SimulationModalProps> = ({
  isOpen,
  onClose,
  subscriberCount = 0,
  initialCooldown = 0,
  onSent,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<{
    total: number;
    sent: number;
    failed: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Modal di-mount saat dibuka, sehingga jeda yang masih berjalan di server langsung berlaku.
  const [cooldown, setCooldown] = useState(initialCooldown);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [toastProgress, setToastProgress] = useState(100);

  const handleClose = useCallback(() => {
    if (isLoading) return;
    setResult(null);
    setError(null);
    setShowSuccessToast(false);
    onClose();
  }, [isLoading, onClose]);

  // Toast progress countdown timer (6 detik)
  useEffect(() => {
    if (!showSuccessToast) return;
    const duration = 6000;
    const intervalTime = 50;
    const decrement = (intervalTime / duration) * 100;

    const timer = setInterval(() => {
      setToastProgress((prev) => {
        if (prev <= decrement) {
          clearInterval(timer);
          setShowSuccessToast(false);
          return 0;
        }
        return prev - decrement;
      });
    }, intervalTime);

    return () => clearInterval(timer);
  }, [showSuccessToast]);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isLoading) {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isLoading, handleClose]);

  if (!isOpen) return null;

  const handleTriggerSimulation = async () => {
    if (isLoading || cooldown > 0) return;
    setIsLoading(true);
    setError(null);
    setResult(null);
    setShowSuccessToast(false);

    try {
      const data = await notificationService.simulate();
      setResult(data);
      setShowSuccessToast(true);
      setToastProgress(100);
      setCooldown(SIMULATION_COOLDOWN_SECONDS);
      onSent?.();
    } catch (err: unknown) {
      console.error("[SimulationModal] Error sending simulation:", err);
      if (axios.isAxiosError(err)) {
        const retryAfter = Number(err.response?.headers?.["retry-after"]);
        if (err.response?.status === 429 && Number.isFinite(retryAfter)) setCooldown(retryAfter);
      }
      const apiMessage = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string } | undefined)?.message
        : undefined;
      setError(apiMessage ?? "Gagal memproses pengiriman simulasi notifikasi ke server.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Toast Notifikasi Sukses Mengambang di Atas Modal (Mirip Notifikasi Login) */}
      {showSuccessToast && result && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 sm:top-6 inset-x-0 z-[70] pointer-events-none flex justify-center px-4 animate-in fade-in slide-in-from-top-4 duration-300"
        >
          <div className="pointer-events-auto relative w-full max-w-sm sm:max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-emerald-200/90 dark:border-emerald-800/70 overflow-hidden shadow-2xl shadow-emerald-950/15 transition-all duration-200 text-left">
            <div className="p-3.5 sm:p-4 flex items-center gap-3 sm:gap-3.5">
              {/* Circular Icon with Pulse */}
              <div className="relative flex items-center justify-center shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full opacity-30 animate-pulse bg-emerald-400 dark:bg-emerald-500" />
                <div className="relative w-10 h-10 rounded-full flex items-center justify-center border shadow-2xs bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400">
                  <MdNotificationsActive size={20} />
                </div>
              </div>

              {/* Teks Informasi: SIMULASI BERHASIL DIKIRIM! */}
              <div className="flex-1 min-w-0 pr-1 text-left">
                <h4 className="text-xs sm:text-sm text-slate-900 dark:text-white leading-snug truncate">
                  <span className="font-extrabold uppercase">SIMULASI BERHASIL DIKIRIM!</span>
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-normal truncate">
                  Terkirim ke <span className="font-semibold text-emerald-600 dark:text-emerald-400">{result.sent}</span> dari {result.total} perangkat (Gagal: {result.failed}). Cek HP penguji.
                </p>
              </div>

              {/* Tombol Tutup (X) */}
              <button
                type="button"
                onClick={() => setShowSuccessToast(false)}
                className="p-1.5 -mr-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                aria-label="Tutup notifikasi sukses"
              >
                <X size={16} />
              </button>
            </div>

            {/* Garis Loading Bar di Bagian Kotak Bawah */}
            <div className="w-full h-1 bg-slate-100 dark:bg-slate-800/80 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-75 ease-linear"
                style={{ width: `${toastProgress}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="simulation-modal-title"
      >
      {/* Backdrop click to close */}
      <div
        className="absolute inset-0"
        onClick={handleClose}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl transition-all duration-200 text-left my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 sm:px-6 py-4 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="flex items-center gap-3 min-w-0">
            {/* 1. Ikon notifikasi kuning bersih tanpa gradien hitam */}
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-500/40 shadow-2xs">
              <MdNotificationsActive className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              {/* 2. Judul pop up: Simulasi Notifikasi Gempa. */}
              <h2
                id="simulation-modal-title"
                className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white truncate"
              >
                Simulasi Notifikasi Gempa.
              </h2>
              {/* 3. Teks deskripsi: Simulasi dan contoh notifikasi ke pengguna */}
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                Simulasi dan contoh notifikasi ke pengguna
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
            aria-label="Tutup modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* 4 & 5. Kotak Penjelasan "Aksi ini membroadcast..." DIPINDAHKAN KE ATAS dengan IKON TANDA SERU KUNING */}
          <div className="flex gap-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-amber-50/50 dark:bg-amber-950/20 p-3.5 rounded-2xl border border-amber-200/70 dark:border-amber-800/40">
            <AlertCircle className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <p className="font-semibold text-slate-800 dark:text-slate-200">
                Aksi ini membroadcast satu kali notifikasi uji coba ke seluruh HP yang telah berlangganan Web Push PWA SIGAP.
              </p>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                <p>
                  • Bertanda resmi <strong className="text-slate-900 dark:text-slate-100">[SIMULASI]</strong> tanpa kata-kata darurat yang menakutkan.
                </p>
                <p>
                  • <strong className="text-emerald-600 dark:text-emerald-400">Aman:</strong> Tidak mengubah status alert utama di portal warga.
                </p>
              </div>
            </div>
          </div>

          {/* 4. Kotak Status Subscriber (1 Perangkat HP Terhubung) DITUKAR KE BAWAH */}
          <div
            className={`flex items-center justify-between p-3.5 rounded-2xl border ${
              subscriberCount > 0
                ? "bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-300/80 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200"
                : "bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone
                className={`h-5 w-5 shrink-0 ${
                  subscriberCount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                }`}
              />
              <div className="text-xs min-w-0">
                <span className="font-bold">
                  {subscriberCount > 0
                    ? `${subscriberCount} Perangkat HP Terhubung`
                    : "Belum Ada Perangkat Terhubung"}
                </span>
                <p className="text-[11px] opacity-80 mt-0.5 leading-snug">
                  {subscriberCount > 0
                    ? "Perangkat ini siap menerima Web Push uji coba saat tombol ditekan."
                    : "Buka SIGAP di HP penguji & klik 'Izinkan Notifikasi' terlebih dahulu."}
                </p>
              </div>
            </div>

            <span
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0 ml-2 border ${
                subscriberCount > 0
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-600"
              }`}
            >
              {subscriberCount > 0 ? "Siap Demo" : "Menunggu HP"}
            </span>
          </div>

          {/* 7 & 8. Desain Baru Pratinjau Tampilan Notifikasi di Layar HP */}
          <div className="space-y-2 pt-1">
            {/* 8. Teks pratinjau ganti ke "Tampilan Notifikasi Simulasi", ukuran diperbesar, jangan warna abu */}
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
              <h3 className="text-xs sm:text-sm font-black tracking-tight text-slate-900 dark:text-slate-100">
                Tampilan Notifikasi Simulasi
              </h3>
            </div>

            {/* Realistic Smartphone Notification Card */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/80 p-4 space-y-3 shadow-xs">
              {/* Notif Header: Brand + Time */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <img
                    src="/assets/icons/icon-192.png"
                    alt="SIGAP"
                    className="h-5 w-5 rounded-md object-cover shadow-2xs"
                  />
                  <span className="text-[11px] font-black text-slate-900 dark:text-white">
                    SIGAP PWA
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                    Sekarang
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <Radio size={12} className="text-amber-500 animate-pulse" />
                  <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                    Uji Coba
                  </span>
                </div>
              </div>

              {/* Title & Body Content */}
              <div className="space-y-1">
                <h4 className="text-xs sm:text-[13px] font-black text-slate-900 dark:text-white leading-snug">
                  [SIMULASI] Uji Coba Notifikasi Gempa Pangandaran
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Contoh simulasi sistem notifikasi SIGAP Desa Cibenda, berhasil melakukan simulasi notifikasi gempa Pangandaran
                </p>
              </div>

              {/* 6. Gambar Shakemap TIDAK TERPOTONG dengan background putih bersih */}
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-300 bg-white p-2.5 shadow-xs">
                <img
                  src="/assets/image/shakemap-simulasi-pangandaran.jpg"
                  alt="Peta Guncangan Shakemap BMKG Pangandaran"
                  className="w-full max-h-56 sm:max-h-64 object-contain rounded-lg mx-auto"
                />
                <div className="mt-2 text-center border-t border-slate-100 pt-1.5">
                  <span className="text-[10px] font-semibold text-slate-500">
                    Peta Guncangan (Shakemap) Resmi BMKG • Wilayah Pangandaran
                  </span>
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-bold">Gagal Mengirim Simulasi</p>
                <p className="text-[11px] opacity-90 mt-0.5">{error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800 px-5 sm:px-6 py-4 bg-slate-50/50 dark:bg-slate-800/30">
          <button
            type="button"
            onClick={handleClose}
            disabled={isLoading}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {result ? "Tutup" : "Batal"}
          </button>

          {/* 9. Button ganti teks ke "Kirim Notifikasi", ikon pesawat dihapus, warna kuning */}
          <button
            type="button"
            onClick={handleTriggerSimulation}
            disabled={isLoading || subscriberCount === 0 || cooldown > 0}
            className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-500 active:bg-amber-600 dark:bg-amber-500 dark:hover:bg-amber-400 border border-amber-300 dark:border-amber-400 shadow-sm transition-all hover:shadow-md disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 disabled:border-transparent disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-slate-950" />
                <span>Mengirim ke HP...</span>
              </span>
            ) : cooldown > 0 ? (
              <span>Tunggu {cooldown}d...</span>
            ) : (
              <span>Kirim Notifikasi</span>
            )}
          </button>
        </div>
      </div>
    </div>
    </>
  );
};
