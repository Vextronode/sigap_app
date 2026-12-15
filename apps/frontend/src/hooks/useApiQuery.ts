import { replaceEqualDeep, useQuery, type QueryKey, type UseQueryOptions } from "@tanstack/react-query";
import { getCachedAt } from "../utils/queryFreshness";

/**
 * Data dari cache service worker tidak digabung dengan data sebelumnya, agar penanda
 * cache (bergantung pada objek data) tidak hilang atau tertinggal.
 */
const keepCacheMarker = (oldData: unknown, newData: unknown) =>
  getCachedAt(oldData) !== undefined || getCachedAt(newData) !== undefined
    ? newData
    : replaceEqualDeep(oldData, newData);

type ApiQueryConfig<TQueryFnData, TError, TData, TQueryKey extends QueryKey> = {
  queryKey: TQueryKey;
  queryFn: () => Promise<TQueryFnData>;
  options?: Omit<UseQueryOptions<TQueryFnData, TError, TData, TQueryKey>, "queryKey" | "queryFn">;
};

export const useApiQuery = <
  TQueryFnData,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>({
  queryKey,
  queryFn,
  options,
}: ApiQueryConfig<TQueryFnData, TError, TData, TQueryKey>) =>
  useQuery<TQueryFnData, TError, TData, TQueryKey>({
    queryKey,
    queryFn,
    structuralSharing: keepCacheMarker,
    ...options,
  });
