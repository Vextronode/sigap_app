import { apiClient, protectedPath, publicPath } from "./apiClient";
import type { ApiResponse } from "../types/api";

export type NotificationPayload = {
  alertId: string;
  level: "GREEN" | "YELLOW" | "ORANGE" | "RED";
  title: string;
  body: string;
  icon: string;
  image?: string;
  url: string;
  updatedAt: string;
};

export const notificationService = {
  getVapidPublicKey: async () => {
    const response = await apiClient.get<ApiResponse<{ publicKey: string }>>(
      "/public/notifications/vapid-public-key"
    );
    return response.data.data.publicKey;
  },

  getLatest: async () => {
    const response = await apiClient.get<ApiResponse<NotificationPayload | null>>(
      publicPath("/notifications/latest")
    );
    return response.data.data;
  },

  subscribe: async (subscription: PushSubscriptionJSON) => {
    await apiClient.post(publicPath("/notifications/subscribe"), subscription);
  },

  unsubscribe: async (endpoint: string) => {
    await apiClient.post(publicPath("/notifications/unsubscribe"), { endpoint });
  },

  getSubscriberCount: async (): Promise<number> => {
    try {
      const response = await apiClient.get<ApiResponse<{ total: number }>>(
        protectedPath("/notifications/subscribers/count")
      );
      return response.data.data?.total ?? 0;
    } catch {
      return 0;
    }
  },

  getSimulationStatus: async (): Promise<{ enabled: boolean; retryAfterSeconds: number }> => {
    const response = await apiClient.get<
      ApiResponse<{ enabled: boolean; retryAfterSeconds: number }>
    >(protectedPath("/notifications/simulate"));
    return response.data.data;
  },

  simulate: async (): Promise<{ total: number; sent: number; failed: number }> => {
    const response = await apiClient.post<
      ApiResponse<{ total: number; sent: number; failed: number }>
    >(protectedPath("/notifications/simulate"));
    return response.data.data;
  },
};

