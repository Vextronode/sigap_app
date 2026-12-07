import { useQuery } from "@tanstack/react-query";
import { notificationService } from "../../../services/notificationService";

/** Status simulasi notifikasi dari server (ADR-056): aktif atau tidak, dan sisa jeda. */
export const useSimulationStatus = () =>
  useQuery({
    queryKey: ["admin", "notification-simulation"],
    queryFn: () => notificationService.getSimulationStatus(),
    staleTime: 30_000,
  });
