import { useApiQuery } from "../../../hooks/useApiQuery";
import { tsunamiService } from "../../../services/tsunamiService";

export const useTsunamiStatus = () =>
  useApiQuery({
    queryKey: ["tsunami", "status"] as const,
    queryFn: tsunamiService.getStatus,
    options: {
      // Sama dengan banner alert agar kartu tsunami dan banner tidak berbeda lama (ADR-063).
      staleTime: 30_000,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
    },
  });
