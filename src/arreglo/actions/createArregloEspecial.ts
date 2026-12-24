import { arregloApi } from '../api/arregloApi';
import type {
  Arreglo,
  ArregloMediaResponse,
  ArregloResponse,
  CreateArregloEspecialDto,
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

export const createArregloEspecial = async (
  data: CreateArregloEspecialDto
): Promise<Arreglo> => {
  const response = await arregloApi.post<ArregloResponse>('/especiales', data);

  return {
    ...response.data,
    esEspecial: true,
    estado: response.data.estado || 'activo',
    media: (response.data.media || []).map(mapMediaResponse),
  };
};
