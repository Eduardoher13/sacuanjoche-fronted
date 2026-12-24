import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getArreglos } from '../actions/getArreglos';
import { getArreglosEspeciales } from '../actions/getArreglosEspeciales';
import type { Arreglo } from '../types/arreglo.interface';
import type { PaginatedResponse } from '@/shared/types/pagination';
import type { ArregloEstado } from '@/shared/types/estados.types';

interface UseArregloOptions {
  limit?: number;
  offset?: number;
  q?: string;
  usePagination?: boolean;
  estado?: ArregloEstado | boolean;
  tipo?: 'normal' | 'especial';
}

export const useArreglo = (options?: UseArregloOptions) => {
  const normalizedQ = options?.q?.trim() || undefined;
  const tipo = options?.tipo ?? 'normal';

  const query = useQuery<Arreglo[] | PaginatedResponse<Arreglo>>({
    queryKey: ['arreglos', tipo, normalizedQ],
    queryFn: () =>
      tipo === 'especial'
        ? getArreglosEspeciales({
            limit: 10000,
            offset: 0,
            ...(normalizedQ && { q: normalizedQ }),
          })
        : getArreglos({
            limit: 10000,
            offset: 0,
            ...(normalizedQ && { q: normalizedQ }),
          }),
    staleTime: 0,
    retry: 1,
  });

  const filteredArreglos = useMemo(() => {
    if (!query.data) return [];

    const allArreglos = Array.isArray(query.data)
      ? query.data
      : (query.data as PaginatedResponse<Arreglo>).data || [];

    return allArreglos.filter((arreglo) => {
      if (tipo === 'normal' && arreglo.esEspecial === true) return false;

      if (options?.estado === undefined) return true;

      const estadoFilter: ArregloEstado =
        typeof options.estado === 'string'
          ? options.estado
          : options.estado
            ? 'activo'
            : 'inactivo';

      return arreglo.estado === estadoFilter;
    });
  }, [options?.estado, query.data, tipo]);

  const arreglos = useMemo(() => {
    if (!options?.usePagination) return filteredArreglos;

    const offset = options.offset ?? 0;
    const limit = options.limit ?? 10;
    return filteredArreglos.slice(offset, offset + limit);
  }, [filteredArreglos, options?.limit, options?.offset, options?.usePagination]);

  return {
    arreglos,
    totalItems: filteredArreglos.length,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};
