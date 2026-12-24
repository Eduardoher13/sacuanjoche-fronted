import { arregloApi } from '../api/arregloApi';
import type {
  Arreglo,
  ArregloMediaResponse,
  ArregloResponse,
  GetArreglosParams,
  Media,
} from '../types/arreglo.interface';

const mapMediaResponse = (media: ArregloMediaResponse): Media => ({
  idArregloMedia: media.idArregloMedia,
  idMedia: media.idArregloMedia,
  idArreglo: media.idArreglo,
  url: media.url,
  objectKey: media.objectKey,
  orden: media.orden || 0,
  isPrimary: media.isPrimary || false,
  tipo: media.tipo || 'imagen',
  altText: media.altText,
  activo: media.activo !== undefined ? media.activo : true,
  fechaCreacion: media.fechaCreacion,
  fechaUltAct: media.fechaUltAct,
});

const mapArregloResponse = (arreglo: ArregloResponse): Arreglo => ({
  ...arreglo,
  esEspecial: true,
  estado: arreglo.estado || 'activo',
  media: (arreglo.media || []).map(mapMediaResponse),
});

export const getArreglosEspeciales = async (
  params?: GetArreglosParams
): Promise<Arreglo[]> => {
  const response = await arregloApi.get<ArregloResponse[]>('/especiales', {
    params: {
      limit: params?.limit ?? 10000,
      offset: params?.offset ?? 0,
      ...(params?.q?.trim() && { q: params.q.trim() }),
    },
  });

  return response.data.map(mapArregloResponse);
};
