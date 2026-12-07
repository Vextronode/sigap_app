import { useEffect, useRef } from "react";
import { Menu, Moon, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Badge } from "../components/ui/Badge";
import { useUiStore } from "../stores/uiStore";
import type { CurrentAlert } from "../types/dashboard";
import { getAlertMeta } from "../utils/status";

type TopNavbarProps = {
  alert?: CurrentAlert | null;
  isLoading?: boolean;
  isError?: boolean;
};

export const TopNavbar = ({ alert, isLoading = false, isError = false }: TopNavbarProps) => {
  const toggleTheme = useUiStore((state) => state.toggleTheme);
  const theme = useUiStore((state) => state.theme);
  const meta = getAlertMeta(alert);
  const openSidebar = useUiStore((state) => state.openSidebar);
  const location = useLocation();

  const isAdminRoute = location.pathname.startsWith("/admin");
  const headerRef = useRef<HTMLElement>(null);

  // tinggi top bar sticky diekspos ke --topbar-h agar scroll-padding-top di html selalu sesuai
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty("--topbar-h", `${header.offsetHeight}px`);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <header className="top-navbar" ref={headerRef}>
      <button 
        className="icon-button top-navbar__menu" 
        type="button" 
        onClick={openSidebar} 
        aria-label="Buka menu"
      >        
        <Menu size={22} />
      </button>

      <div className="top-navbar__title">
        <strong>{isAdminRoute ? "ADMIN SIGAP" : "SIGAP Desa Cibenda"}</strong>
        <span>Sistem Informasi Gawat Darurat & Monitoring Cuaca</span>
      </div>

      <div className="top-navbar__actions">
        {!isAdminRoute && (
          <>
            <Badge tone={isError ? "neutral" : meta.tone}>
              {isLoading
                ? "Status: Memuat"
                : isError
                  ? "Status: Tidak tersedia"
                  : !alert
                    ? "Status: Belum ada"
                    : `Status: ${meta.label}`}
            </Badge>
            <span className="w-px h-6 bg-[color:var(--border)] mx-1" aria-hidden="true" />
          </>
        )}

        <button className="icon-button" type="button" onClick={toggleTheme} aria-label="Ganti tema">
          {theme === "light" ? <Moon size={20} /> : <Sun size={20} />}
        </button>
      </div>
    </header>
  );
};
