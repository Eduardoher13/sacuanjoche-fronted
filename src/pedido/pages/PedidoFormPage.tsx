import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebounce } from '@/shared/hooks/useDebounce';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { useArreglo } from '@/arreglo/hook/useArreglo';
import {
  MapboxAddressSearch,
  type MapboxAddressData,
} from '@/shared/components/Custom/MapboxAddressSearch';
import { Badge } from '@/shared/components/ui/badge';
import { toast } from 'sonner';
import { cleanErrorMessage } from '@/shared/utils/toastHelpers';
import {
  formatTelefonoForBackend,
} from '@/shared/utils/validation';
import { ClienteSelect } from '../components/ClienteSelect';
import { ArregloCard } from '../components/ArregloCard';
import { CarritoArreglos } from '../components/CarritoArreglos';
import { MdLocationOn, MdPerson, MdShoppingCart, MdSave } from 'react-icons/md';
import type { CreatePedidoDto, Pedido } from '../types/pedido.interface';
import type { Arreglo } from '@/arreglo/types/arreglo.interface';
import type { CreateDireccionDto } from '@/cliente/types/direccion.interface';
import { usePedidoCart } from '../hook/usePedidoCart';
import { useUserIdEmpleado } from '@/shared/utils/getUserId';
import {
  createContactoEntrega,
  createDetallePedido,
  createPedido,
  updateContactoEntrega,
  updateDetallePedido,
  updatePedido,
} from '../actions';
import { getPedidoById } from '../actions/getPedidoById';
import { getDetallePedidoByPedidoId } from '../actions/getDetallePedidoByPedidoId';
import { createDireccion, updateDireccion } from '@/cliente/actions';

interface PedidoFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: {
    pedido: CreatePedidoDto;
    direccion?: CreateDireccionDto;
    contactoEntrega: {
      nombre: string;
      apellido: string;
      telefono: string;
    };
    detalles: Array<{
      idArreglo: number;
      cantidad: number;
      precioUnitario: number;
      subtotal: number;
    }>;
  }) => void;
  isLoading?: boolean;
  pedido?: import('../types/pedido.interface').Pedido | null;
  onCreateNewClient?: () => void;
  preselectedClienteId?: string;
  onPreselectedClienteApplied?: () => void;
}

interface FormValues {
  idCliente: string;
  fechaEntregaEstimada: string;
  costoEnvio: string;
  contactoNombre: string;
  contactoApellido: string;
  contactoTelefono: string;
  direccionTexto: string;
}

type PedidoFormSubmitPayload = Parameters<PedidoFormProps['onSubmit']>[0];

export default function PedidoFormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { idPedido } = useParams<{ idPedido?: string }>();
  const isEditing = Boolean(idPedido);

  const [open, setOpen] = useState(true);
  const [preselectedClienteId, setPreselectedClienteId] = useState('');

  useEffect(() => {
    const selectedClientId = (location.state as { selectedClientId?: number } | null)
      ?.selectedClientId;

    if (selectedClientId) {
      setPreselectedClienteId(String(selectedClientId));
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);

  const pedidoQuery = useQuery({
    queryKey: ['pedido', idPedido],
    queryFn: () => getPedidoById(Number(idPedido)),
    enabled: isEditing && Boolean(idPedido),
  });

  const detallesQuery = useQuery({
    queryKey: ['detalle-pedido', idPedido],
    queryFn: () => getDetallePedidoByPedidoId(Number(idPedido)),
    enabled: isEditing && Boolean(idPedido),
  });

  const pedido: Pedido | null = useMemo(() => {
    if (!pedidoQuery.data) return null;
    const base = pedidoQuery.data;
    const detalles = detallesQuery.data;
    if (Array.isArray(detalles) && detalles.length > 0) {
      return { ...base, detalles };
    }
    return base;
  }, [pedidoQuery.data, detallesQuery.data]);

  const handleClose = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (!nextOpen) {
        navigate('/admin/pedidos', { replace: true });
      }
    },
    [navigate],
  );

  const handleCreateNewClient = useCallback(() => {
    navigate('/admin/clientes', {
      state: {
        openForm: true,
        returnTo: isEditing
          ? `/admin/pedidos/${idPedido}/editar`
          : '/admin/pedidos/nuevo',
      },
    });
  }, [idPedido, isEditing, navigate]);

  const submitMutation = useMutation({
    mutationFn: async (payload: PedidoFormSubmitPayload) => {
      const telefonoIngresado =
        payload.contactoEntrega.telefono?.trim() || '';
      const digitosTelefono = telefonoIngresado.replace(/\D/g, '');
      const telefonoValido =
        digitosTelefono.length === 8 ||
        (digitosTelefono.startsWith('505') && digitosTelefono.length === 11);

      const telefonoBackend =
        telefonoIngresado && telefonoValido
          ? formatTelefonoForBackend(telefonoIngresado)
          : null;

      // Dirección: si viene en payload, crear o actualizar
      let idDireccionFinal = pedido?.idDireccion ?? 0;
      if (payload.direccion) {
        if (isEditing && idDireccionFinal) {
          await updateDireccion(idDireccionFinal, payload.direccion);
        } else {
          const direccionCreada = await createDireccion(payload.direccion);
          if (!direccionCreada.idDireccion) {
            throw new Error('No se pudo crear la dirección');
          }
          idDireccionFinal = direccionCreada.idDireccion;
        }
      }

      // Contacto de entrega: crear o actualizar
      let idContactoEntregaFinal = pedido?.idContactoEntrega ?? 0;
      if (isEditing && idContactoEntregaFinal) {
        await updateContactoEntrega(idContactoEntregaFinal, {
          nombre: payload.contactoEntrega.nombre,
          apellido: payload.contactoEntrega.apellido,
          telefono: telefonoBackend,
        });
      } else {
        const contactoCreado = await createContactoEntrega({
          nombre: payload.contactoEntrega.nombre,
          apellido: payload.contactoEntrega.apellido,
          telefono: telefonoBackend,
        });
        if (!contactoCreado.idContactoEntrega) {
          throw new Error('No se pudo crear el contacto de entrega');
        }
        idContactoEntregaFinal = contactoCreado.idContactoEntrega;
      }

      // Crear o actualizar pedido
      let idPedidoFinal = pedido?.idPedido ?? 0;
      if (isEditing && pedido?.idPedido) {
        await updatePedido(pedido.idPedido, {
          canal: payload.pedido.canal,
          idPago: null,
          idEmpleado: payload.pedido.idEmpleado,
          idCliente: payload.pedido.idCliente,
          idDireccion: idDireccionFinal,
          idContactoEntrega: idContactoEntregaFinal,
          idFolio: payload.pedido.idFolio ?? 2,
          fechaEntregaEstimada: payload.pedido.fechaEntregaEstimada,
          direccionTxt: payload.pedido.direccionTxt,
        });
        idPedidoFinal = pedido.idPedido;
      } else {
        const pedidoCreado = await createPedido({
          ...payload.pedido,
          idPago: null,
          idDireccion: idDireccionFinal,
          idContactoEntrega: idContactoEntregaFinal,
          idFolio: payload.pedido.idFolio ?? 2,
        });
        idPedidoFinal = pedidoCreado.idPedido;
      }

      // Detalles: crear/actualizar (y best-effort para removidos)
      const existingDetalles = Array.isArray(detallesQuery.data)
        ? detallesQuery.data
        : Array.isArray(pedido?.detalles)
          ? pedido!.detalles!
          : [];

      const existingByArreglo = new Map(
        existingDetalles.map((d) => [d.idArreglo, d]),
      );
      const nextByArreglo = new Map(
        payload.detalles.map((d) => [d.idArreglo, d]),
      );

      for (const detalle of payload.detalles) {
        const existing = existingByArreglo.get(detalle.idArreglo);
        if (existing?.idDetallePedido) {
          await updateDetallePedido(existing.idDetallePedido, {
            cantidad: detalle.cantidad,
            precioUnitario: detalle.precioUnitario,
            subtotal: detalle.subtotal,
          });
        } else {
          await createDetallePedido({
            idPedido: idPedidoFinal,
            idArreglo: detalle.idArreglo,
            cantidad: detalle.cantidad,
            precioUnitario: detalle.precioUnitario,
            subtotal: detalle.subtotal,
          });
        }
      }

      // Intentar “eliminar” detalles removidos seteando cantidad=0
      for (const existing of existingDetalles) {
        if (
          !nextByArreglo.has(existing.idArreglo) &&
          existing.idDetallePedido
        ) {
          try {
            await updateDetallePedido(existing.idDetallePedido, {
              cantidad: 0,
              subtotal: 0,
            });
          } catch {
            // best-effort: si el backend no permite 0, no bloquear el guardado
          }
        }
      }

      return idPedidoFinal;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['pedidos'] });
      toast.success(isEditing ? 'Pedido actualizado' : 'Pedido creado');
      navigate('/admin/pedidos', { replace: true });
    },
    onError: (error: any) => {
      toast.error('No se pudo guardar el pedido', {
        description: cleanErrorMessage(error),
        duration: 5000,
      });
    },
  });

  // Mientras carga un pedido en edición, dejar el modal abierto pero deshabilitar submit
  const isLoading =
    submitMutation.isPending || (isEditing && pedidoQuery.isLoading);

  return (
    <PedidoFormPageDialog
      open={open}
      onOpenChange={handleClose}
      onSubmit={(data) => submitMutation.mutate(data)}
      isLoading={isLoading}
      pedido={pedido}
      onCreateNewClient={handleCreateNewClient}
      preselectedClienteId={preselectedClienteId}
      onPreselectedClienteApplied={() => setPreselectedClienteId('')}
    />
  );
}

function PedidoFormPageDialog({
  open,
  onOpenChange,
  onSubmit,
  isLoading = false,
  pedido,
  onCreateNewClient,
  preselectedClienteId,
  onPreselectedClienteApplied,
}: PedidoFormProps) {
  // Obtener el idEmpleado del usuario autenticado
  const idEmpleado = useUserIdEmpleado();

  // Hook del formulario
  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      idCliente: '',
      fechaEntregaEstimada: '',
      costoEnvio: '',
      contactoNombre: '',
      contactoApellido: '',
      contactoTelefono: '',
      direccionTexto: '',
    },
  });

  // Observar valores del formulario
  const formValues = watch();
  const [confirmTelefonoOpen, setConfirmTelefonoOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] =
    useState<PedidoFormSubmitPayload | null>(null);

  // Estado de dirección (Mapbox data)
  const [direccionData, setDireccionData] = useState<MapboxAddressData | null>(
    null,
  );
  const [mapboxSearchValue, setMapboxSearchValue] = useState('');

  // Hook del carrito de pedidos
  const {
    items: arreglosSeleccionados,
    subtotal: subtotalProductos,
    addItem: addItemToCart,
    removeItem: removeItemFromCart,
    updateQuantity: updateItemQuantity,
    clear: clearCart,
  } = usePedidoCart();

  // Estado de búsqueda de arreglos (optimizado)
  const [searchArreglo, setSearchArreglo] = useState('');
  const [tipoArreglo, setTipoArreglo] = useState<'normal' | 'especial'>(
    'normal',
  );
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 3; // Mostrar solo 3 arreglos por página
  const debouncedSearch = useDebounce(searchArreglo, 300);
  const previousSearchRef = useRef<string | null>(null);
  const isInitialMountRef = useRef(true);

  // Obtener arreglos usando el hook (filtra por estado activo en el frontend)
  const { arreglos } = useArreglo({
    limit: 100, // Obtener más para poder paginar
    q: debouncedSearch || undefined,
    estado: 'activo', // El hook filtra por estado en el frontend usando ArregloEstado
    tipo: tipoArreglo,
  });

  // Paginación de arreglos - asegurar que siempre muestre exactamente itemsPerPage o menos
  const paginatedArreglos = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const sliced = arreglos.slice(startIndex, endIndex);
    return sliced;
  }, [arreglos, currentPage, itemsPerPage]);

  const totalPages = Math.max(1, Math.ceil(arreglos.length / itemsPerPage));

  // Inicializar el ref en el primer render
  useEffect(() => {
    if (isInitialMountRef.current) {
      previousSearchRef.current = debouncedSearch || '';
      isInitialMountRef.current = false;
    }
  }, []);

  // Resetear página SOLO cuando cambia la búsqueda (no cuando el usuario navega)
  useEffect(() => {
    // Saltar en el primer render
    if (isInitialMountRef.current) {
      return;
    }

    const currentSearch = debouncedSearch || '';
    const previousSearch = previousSearchRef.current || '';

    // Solo resetear si la búsqueda realmente cambió
    if (currentSearch !== previousSearch) {
      previousSearchRef.current = currentSearch;
      // Solo resetear a página 1 si realmente cambió la búsqueda
      setCurrentPage(1);
    }
  }, [debouncedSearch]);

  // Asegurar que currentPage no exceda totalPages cuando cambian los arreglos
  useEffect(() => {
    if (totalPages > 0 && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  useEffect(() => {
    if (!open || !!pedido || !preselectedClienteId) {
      return;
    }

    setValue('idCliente', preselectedClienteId);
    onPreselectedClienteApplied?.();
  }, [onPreselectedClienteApplied, open, pedido, preselectedClienteId, setValue]);

  // Prellenar formulario cuando se edita un pedido
  useEffect(() => {
    if (pedido && open) {
      const fechaEntrega = pedido.fechaEntregaEstimada
        ? new Date(pedido.fechaEntregaEstimada).toISOString().slice(0, 10)
        : '';
      const costoEnvio =
        typeof pedido.costoEnvio === 'string'
          ? pedido.costoEnvio
          : String(pedido.costoEnvio || '0');

      reset({
        idCliente: String(pedido.idCliente),
        fechaEntregaEstimada: fechaEntrega,
        costoEnvio: costoEnvio,
        contactoNombre: pedido.contactoEntrega?.nombre || '',
        contactoApellido: pedido.contactoEntrega?.apellido || '',
        contactoTelefono: pedido.contactoEntrega?.telefono || '',
        direccionTexto: pedido.direccionTxt || '',
      });

      // Prellenar dirección del mapa si existe
      if (pedido.direccion) {
        const direccionMapbox: MapboxAddressData = {
          formattedAddress: pedido.direccion.formattedAddress,
          country: pedido.direccion.country,
          adminArea: pedido.direccion.adminArea,
          city: pedido.direccion.city,
          neighborhood: pedido.direccion.neighborhood,
          street: pedido.direccion.street,
          houseNumber: pedido.direccion.houseNumber,
          postalCode: pedido.direccion.postalCode,
          referencia: pedido.direccion.referencia,
          lat: pedido.direccion.lat.toString(),
          lng: pedido.direccion.lng.toString(),
          provider: pedido.direccion.provider,
          placeId: pedido.direccion.placeId,
          accuracy: pedido.direccion.accuracy,
          geolocation: pedido.direccion.geolocation,
        };
        setDireccionData(direccionMapbox);
        setMapboxSearchValue(direccionMapbox.formattedAddress);
      }

      // Prellenar carrito con detalles del pedido (SILENT - sin toasts)
      if (pedido.detalles && pedido.detalles.length > 0) {
        clearCart();
        // Usar setTimeout para asegurar que clearCart se complete antes de agregar items
        setTimeout(() => {
          pedido.detalles?.forEach((detalle) => {
            if (detalle.arreglo) {
              const arreglo: Arreglo = {
                idArreglo: detalle.arreglo.idArreglo,
                idFormaArreglo: detalle.arreglo.idFormaArreglo || 0,
                nombre: detalle.arreglo.nombre,
                descripcion: detalle.arreglo.descripcion || '',
                precioUnitario:
                  typeof detalle.precioUnitario === 'string'
                    ? parseFloat(detalle.precioUnitario)
                    : detalle.precioUnitario,
                estado: detalle.arreglo.estado || 'activo',
                url: detalle.arreglo.url,
              };
              // Agregar el arreglo al carrito SILENT (sin toast)
              addItemToCart(arreglo, true);
              // Actualizar cantidad después de agregar (si la cantidad es diferente de 1) - SILENT
              if (detalle.cantidad > 1) {
                setTimeout(() => {
                  updateItemQuantity(detalle.idArreglo, detalle.cantidad, true);
                }, 100);
              }
            }
          });
        }, 50);
      }
    } else if (!pedido && open) {
      // Resetear cuando se crea un nuevo pedido
      reset({
        idCliente: '',
        fechaEntregaEstimada: '',
        costoEnvio: '',
        contactoNombre: '',
        contactoApellido: '',
        contactoTelefono: '',
        direccionTexto: '',
      });
      setDireccionData(null);
      clearCart();
      setSearchArreglo('');
      setCurrentPage(1);
      previousSearchRef.current = '';
      isInitialMountRef.current = true; // Permitir reinicialización
    }
  }, [pedido, open, reset, clearCart, addItemToCart, updateItemQuantity]);

  const costoEnvioNum = parseFloat(formValues.costoEnvio) || 0;
  const totalPedido = subtotalProductos + costoEnvioNum;

  // Manejar selección de dirección del mapa (NO sobrescribe el texto)
  const handleDireccionChange = useCallback((data: MapboxAddressData) => {
    setDireccionData(data);
    // NO sobrescribir direccionTexto - son campos independientes
    // El usuario puede escribir "2 cuadras al sur" aunque el mapa diga otra cosa
  }, []);

  // Handlers del carrito (delegados al hook - ya están memoizados en el hook)
  const handleAgregarArreglo = addItemToCart;
  const handleRemoverArreglo = removeItemFromCart;
  const handleActualizarCantidad = updateItemQuantity;

  // Manejar envío del formulario
  const onSubmitForm = async (data: FormValues) => {
    // Validar que el usuario tenga idEmpleado
    if (!idEmpleado) {
      toast.error('Error de autenticación', {
        description:
          'No se pudo obtener el ID del empleado. Por favor, inicia sesión nuevamente.',
      });
      return;
    }

    // Validaciones adicionales
    // Permitir guardar pedido sin arreglos si se está editando y no tenía arreglos
    if (arreglosSeleccionados.length === 0) {
      // Si es edición y el pedido original no tenía detalles, permitir continuar
      const pedidoSinDetalles =
        pedido && (!pedido.detalles || pedido.detalles.length === 0);
      if (!pedidoSinDetalles) {
        toast.error('Carrito vacío', {
          description: 'Debes agregar al menos un arreglo al carrito',
        });
        return;
      }
    }

    // Preparar datos de dirección (solo si hay direccionData o si es edición con dirección existente)
    let direccionDto: CreateDireccionDto | undefined = undefined;

    if (direccionData) {
      const lat = parseFloat(direccionData.lat);
      const lng = parseFloat(direccionData.lng);

      if (isNaN(lat) || isNaN(lng)) {
        toast.error('Dirección inválida', {
          description: 'Las coordenadas de la dirección no son válidas',
        });
        return;
      }

      direccionDto = {
        formattedAddress: direccionData.formattedAddress || '',
        country: direccionData.country || 'NIC',
        stateProv: direccionData.adminArea || null,
        city: direccionData.city || '',
        neighborhood: direccionData.neighborhood || '',
        street: direccionData.street || '',
        houseNumber: direccionData.houseNumber || '',
        postalCode: direccionData.postalCode || '',
        referencia: direccionData.referencia || '',
        lat: lat,
        lng: lng,
        provider: direccionData.provider || 'GOOGLE MAPS',
        placeId: direccionData.placeId || '',
        accuracy: direccionData.accuracy || 'ROOFTOP',
        geolocation:
          direccionData.geolocation ||
          JSON.stringify({
            accuracy: 10,
            timestamp: Date.now(),
            coordinates: [lng, lat],
          }),
        activo: true,
      };
    }

    // Preparar datos del pedido (sin idDireccion e idContactoEntrega aún)
    // Si el canal es "interno", nunca enviar idPago
    const pedidoDto: CreatePedidoDto = {
      canal: 'interno',
      idEmpleado,
      idCliente: parseInt(data.idCliente),
      idDireccion: 0, // Se asignará después de crear la dirección
      idContactoEntrega: 0, // Se asignará después de crear el contacto
      fechaEntregaEstimada: new Date(
        `${data.fechaEntregaEstimada}T00:00:00`,
      ).toISOString(),
      direccionTxt: data.direccionTexto, // Usar el texto que el usuario escribió, no el del mapa
    };

    // Preparar detalles
    const detalles = arreglosSeleccionados.map((arr) => ({
      idArreglo: arr.idArreglo,
      cantidad: arr.cantidad,
      precioUnitario: arr.precioUnitario,
      subtotal: 0,
    }));

    const submitPayload: PedidoFormSubmitPayload = {
      pedido: pedidoDto,
      direccion: direccionDto,
      contactoEntrega: {
        nombre: data.contactoNombre,
        apellido: data.contactoApellido,
        telefono: data.contactoTelefono,
      },
      detalles,
    };

    const telefonoIngresado = data.contactoTelefono?.trim() || '';
    const digitosTelefono = telefonoIngresado.replace(/\D/g, '');
    const telefonoValido =
      digitosTelefono.length === 8 ||
      (digitosTelefono.startsWith('505') && digitosTelefono.length === 11);

    if (!pedido && (!telefonoIngresado || !telefonoValido)) {
      setPendingSubmit(submitPayload);
      setConfirmTelefonoOpen(true);
      return;
    }

    onSubmit(submitPayload);
  };

  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      if (!newOpen) {
        reset({
          idCliente: '',
          fechaEntregaEstimada: '',
          costoEnvio: '',
          contactoNombre: '',
          contactoApellido: '',
          contactoTelefono: '',
          direccionTexto: '',
        });
        setDireccionData(null);
        setMapboxSearchValue('');
        clearCart();
        setSearchArreglo('');
        setCurrentPage(1);
        previousSearchRef.current = '';
        isInitialMountRef.current = true; // Permitir reinicialización
      }
      onOpenChange(newOpen);
    },
    [reset, clearCart, onOpenChange],
  );

  const newLocal =
    'bg-linear-to-br from-white to-gray-50/50 rounded-xl p-6 border-2 border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200';
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="bg-white border-gray-200 shadow-2xl max-w-6xl max-h-[90vh] overflow-y-auto p-0">
        <div className="p-6 sm:p-8">
          <DialogHeader className="mb-6">
            <DialogTitle className="text-3xl font-bold text-gray-900">
              {pedido ? 'Editar Pedido' : 'Nuevo Pedido'}
            </DialogTitle>
            <DialogDescription className="text-base text-gray-600 mt-2">
              {pedido
                ? `Edita los datos del pedido #${pedido.idPedido}`
                : 'Completa los datos para crear un nuevo pedido'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmitForm)} className="space-y-6">
            {/* PASO 1: Sección: Cliente */}
            <div className="bg-linear-to-br from-white to-gray-50/50 rounded-xl p-6 border-2 border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
              <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <div className="p-1.5 bg-linear-to-br from-[#50C878] to-[#3aa85c] rounded-lg">
                  <MdPerson className="h-5 w-5 text-white" />
                </div>
                <span>1. Cliente</span>
              </h3>
              <ClienteSelect
                value={formValues.idCliente}
                onChange={(value: string) => setValue('idCliente', value)}
                required
                onCreateNewClient={onCreateNewClient}
              />
              {errors.idCliente && (
                <p className="text-sm text-red-500 mt-1">
                  {errors.idCliente.message}
                </p>
              )}
            </div>

            {/* PASO 2: Sección: Arreglos - Carrito de Compra */}
            <div className="bg-linear-to-br from-white to-gray-50/50 rounded-xl p-6 border-2 border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200 space-y-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <MdShoppingCart className="h-5 w-5 text-[#50C878]" />
                  Catálogo de Arreglos *
                </h3>
                {arreglosSeleccionados.length > 0 && (
                  <Badge className="bg-[#50C878] text-white">
                    {arreglosSeleccionados.length}{' '}
                    {arreglosSeleccionados.length === 1
                      ? 'arreglo'
                      : 'arreglos'}{' '}
                    en el carrito
                  </Badge>
                )}
              </div>

              <div className="mb-4 max-w-xs">
                <Label htmlFor="tipo-arreglo-pedido">Tipo de arreglo</Label>
                <Select
                  value={tipoArreglo}
                  onValueChange={(value: 'normal' | 'especial') => {
                    setTipoArreglo(value);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger id="tipo-arreglo-pedido" className="mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normales</SelectItem>
                    <SelectItem value="especial">Especiales</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Buscador de arreglos */}
              <div className="relative mb-4">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10"></div>
                <Input
                  type="text"
                  value={searchArreglo || ''}
                  onChange={(e) => {
                    const newValue = e.target.value;
                    setSearchArreglo(newValue);
                  }}
                  placeholder="Buscar arreglos por nombre..."
                  className="bg-white border-gray-300 text-gray-900 h-11 text-base pl-10 pr-4"
                />
              </div>

              {/* Grid de arreglos disponibles con paginación */}
              {arreglos.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
                    {paginatedArreglos.map((arreglo: Arreglo) => {
                      const enCarrito = arreglosSeleccionados.find(
                        (a) => a.idArreglo === arreglo.idArreglo,
                      );
                      const cantidadEnCarrito = enCarrito?.cantidad || 0;

                      return (
                        <ArregloCard
                          key={arreglo.idArreglo}
                          arreglo={arreglo}
                          cantidadEnCarrito={cantidadEnCarrito}
                          onAgregar={handleAgregarArreglo}
                          onEliminar={handleRemoverArreglo}
                        />
                      );
                    })}
                  </div>

                  {/* Paginación */}
                  {totalPages > 1 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-4 mb-6 px-4 py-3 bg-gray-50 border-t border-gray-200 rounded-lg">
                      <p className="text-sm text-gray-600 order-2 sm:order-1">
                        Mostrando{' '}
                        <span className="font-semibold text-gray-900">
                          {paginatedArreglos.length > 0
                            ? (currentPage - 1) * itemsPerPage + 1
                            : 0}
                        </span>{' '}
                        a{' '}
                        <span className="font-semibold text-gray-900">
                          {Math.min(
                            currentPage * itemsPerPage,
                            arreglos.length,
                          )}
                        </span>{' '}
                        de{' '}
                        <span className="font-semibold text-gray-900">
                          {arreglos.length}
                        </span>{' '}
                        arreglos
                        {searchArreglo && ` para "${searchArreglo}"`}
                      </p>
                      <div className="flex items-center gap-2 order-1 sm:order-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setCurrentPage((p) => Math.max(1, p - 1))
                          }
                          disabled={currentPage === 1}
                          className="h-9 px-3 border-2 border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                          aria-label="Página anterior"
                        >
                          Anterior
                        </Button>
                        <span className="px-3 sm:px-4 py-1.5 text-sm font-medium text-gray-700 bg-white border-2 border-gray-300 rounded-md min-w-20 text-center">
                          {currentPage} / {totalPages}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setCurrentPage((p) => Math.min(totalPages, p + 1))
                          }
                          disabled={currentPage === totalPages}
                          className="h-9 px-3 border-2 border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                          aria-label="Página siguiente"
                        >
                          Siguiente
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-8 text-gray-500">
                  {searchArreglo ? (
                    <p>No se encontraron arreglos con "{searchArreglo}"</p>
                  ) : (
                    <p>No hay arreglos disponibles</p>
                  )}
                </div>
              )}

              {/* Carrito de compra - Arreglos seleccionados */}
              <CarritoArreglos
                arreglos={arreglosSeleccionados}
                onActualizarCantidad={handleActualizarCantidad}
                onEliminar={handleRemoverArreglo}
              />
            </div>

            {/* PASO 3: Sección: Contacto de Entrega */}
            <div className={newLocal}>
              <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <div className="p-1.5 bg-linear-to-br from-[#50C878] to-[#3aa85c] rounded-lg">
                  <MdPerson className="h-5 w-5 text-white" />
                </div>
                <span>3. Contacto de Entrega *</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="contactoNombre"
                    className="text-sm font-semibold text-gray-700"
                  >
                    Nombre *
                  </Label>
                  <Input
                    id="contactoNombre"
                    {...register('contactoNombre', {
                      required: 'El nombre es requerido',
                    })}
                    placeholder="Juan"
                    className="bg-white border-gray-300 text-gray-900 h-11 text-base"
                  />
                  {errors.contactoNombre && (
                    <p className="text-sm text-red-500 mt-1">
                      {errors.contactoNombre.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="contactoApellido"
                    className="text-sm font-semibold text-gray-700"
                  >
                    Apellido *
                  </Label>
                  <Input
                    id="contactoApellido"
                    {...register('contactoApellido', {
                      required: 'El apellido es requerido',
                    })}
                    placeholder="Pérez"
                    className="bg-white border-gray-300 text-gray-900 h-11 text-base"
                  />
                  {errors.contactoApellido && (
                    <p className="text-sm text-red-500 mt-1">
                      {errors.contactoApellido.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="contactoTelefono"
                    className="text-sm font-semibold text-gray-700"
                  >
                    Teléfono (opcional)
                  </Label>
                  <Input
                    id="contactoTelefono"
                    {...register('contactoTelefono')}
                    placeholder="+505 1234 5678"
                    className="bg-white border-gray-300 text-gray-900 h-11 text-base"
                  />
                  {!formValues.contactoTelefono?.trim() && (
                    <p className="text-sm text-red-600 mt-1 font-medium">
                      Sin número celular de entrega
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* PASO 4: Sección: Dirección */}
            <div className="bg-linear-to-br from-blue-50/30 to-green-50/30 rounded-xl p-6 border-2 border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200 space-y-6">
              <div className="flex items-center gap-3">
                <div
                  className={
                    'p-2 bg-linear-to-br from-[#50C878] to-[#3aa85c] rounded-lg shadow-md'
                  }
                >
                  <MdLocationOn className="h-5 w-5 text-white" />
                </div>
                <div>
                  <Label className="text-lg font-bold text-gray-900">
                    4. Dirección de Entrega *
                  </Label>
                  <p className="text-sm text-gray-600 mt-0.5">
                    Busca y selecciona la ubicación de entrega
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <Label
                  htmlFor="direccionTexto"
                  className="text-sm font-semibold text-gray-700"
                >
                  Dirección de Entrega (Texto) *
                </Label>
                <Input
                  id="direccionTexto"
                  type="text"
                  {...register('direccionTexto', {
                    required: 'La dirección es requerida',
                  })}
                  placeholder="Ej: 2 cuadras al sur del Metrocentro, Barrio Centro"
                  className="bg-white border-gray-300 text-gray-900 focus:border-[#50C878] focus:ring-[#50C878]/40"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Escribe la dirección completa con referencias, cuadras, etc.
                </p>
                {errors.direccionTexto && (
                  <p className="text-sm text-red-500 mt-1">
                    {errors.direccionTexto.message}
                  </p>
                )}
              </div>

              <div className="space-y-3">
                <Label
                  htmlFor="mapboxSearch"
                  className="text-sm font-semibold text-gray-700"
                >
                  Buscar Ubicación en Mapa (Opcional - Solo para coordenadas)
                </Label>
                <p className="text-xs text-gray-500 mb-2">
                  Busca en el mapa para obtener coordenadas. El texto de arriba
                  es independiente.
                </p>
                <MapboxAddressSearch
                  value={mapboxSearchValue}
                  onChange={(value) => {
                    setMapboxSearchValue(value);
                    if (!value.trim()) {
                      setDireccionData(null);
                    }
                  }}
                  onSelect={handleDireccionChange}
                  placeholder="Busca una ubicación en el mapa..."
                  className="bg-white border-gray-300 text-gray-900 focus:border-[#50C878] focus:ring-[#50C878]/40"
                  showMap={true}
                  mapHeight="250px"
                />
              </div>

              {direccionData && (
                <div className="p-4 bg-white rounded-lg border-2 border-[#50C878]/30 shadow-md">
                  <p className="text-base font-semibold text-gray-900 flex items-center gap-2">
                    <MdLocationOn className="h-5 w-5 text-[#50C878]" />
                    {direccionData.formattedAddress}
                  </p>
                </div>
              )}
            </div>

            {/* PASO 5: Sección: Información Adicional */}
            <div className="bg-linear-to-br from-white to-gray-50/50 rounded-xl p-6 border-2 border-gray-200 shadow-sm hover:shadow-md transition-shadow duration-200">
              <h3 className={'text-lg font-bold text-gray-900 mb-4'}>
                5. Información Adicional
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="fechaEntrega"
                    className="text-sm font-semibold text-gray-700"
                  >
                    Fecha de Entrega Estimada *
                  </Label>
                  <Input
                    id="fechaEntrega"
                    type="date"
                    {...register('fechaEntregaEstimada', {
                      required: 'La fecha de entrega es requerida',
                    })}
                    className="bg-white border-gray-300 text-gray-900 h-11 text-base"
                  />
                  {errors.fechaEntregaEstimada && (
                    <p className="text-sm text-red-500 mt-1">
                      {errors.fechaEntregaEstimada.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="costoEnvio"
                    className="text-sm font-semibold text-gray-700"
                  >
                    Costo de Envío (C$)
                  </Label>
                  <Input
                    id="costoEnvio"
                    type="text"
                    inputMode="decimal"
                    {...register('costoEnvio', {
                      pattern: {
                        value: /^\d*\.?\d*$/,
                        message: 'Solo números y punto decimal',
                      },
                      min: {
                        value: 0,
                        message: 'El costo no puede ser negativo',
                      },
                    })}
                    placeholder="0.00"
                    className="bg-white border-gray-300 text-gray-900 h-11 text-base focus:border-[#50C878] focus:ring-[#50C878]/40"
                  />
                  {errors.costoEnvio && (
                    <p className="text-sm text-red-500 mt-1">
                      {errors.costoEnvio.message}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Resumen de Totales */}
            <div className="bg-linear-to-br from-[#50C878]/10 via-[#50C878]/5 to-[#3aa85c]/10 rounded-xl p-6 border-2 border-[#50C878]/30 shadow-lg">
              <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <div className="w-1 h-6 bg-linear-to-b from-[#50C878] to-[#3aa85c] rounded-full" />
                Resumen del Pedido
              </h3>
              <div className="space-y-2">
                <div className="flex justify-between text-gray-700">
                  <span>Subtotal de Productos:</span>
                  <span className="font-semibold">
                    C${subtotalProductos.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>Costo de Envío:</span>
                  <span className="font-semibold">
                    C${costoEnvioNum.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-xl font-bold text-gray-900 pt-2 border-t border-gray-300">
                  <span>Total:</span>
                  <span className="text-[#50C878]">
                    C${totalPedido.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-3 pt-6 border-t border-gray-200 mt-6">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="border-gray-300 text-gray-700 hover:bg-gray-100 h-11 px-6 text-base font-medium"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  isLoading ||
                  (arreglosSeleccionados.length === 0 &&
                    !(
                      pedido &&
                      (!pedido.detalles || pedido.detalles.length === 0)
                    ))
                }
                className="bg-linear-to-r from-[#50C878] to-[#3aa85c] hover:from-[#50C878]/90 hover:to-[#3aa85c]/90 text-white shadow-md shadow-[#50C878]/20 gap-2 h-11 px-6 text-base font-semibold transition-colors duration-150 font-sans rounded-lg"
              >
                <MdSave className="h-5 w-5" />
                {isLoading
                  ? pedido
                    ? 'Guardando...'
                    : 'Creando...'
                  : pedido
                    ? 'Guardar Cambios'
                    : 'Crear Pedido'}
              </Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
      {confirmTelefonoOpen && (
        <Dialog
          open={confirmTelefonoOpen}
          onOpenChange={(open) => {
            setConfirmTelefonoOpen(open);
            if (!open) setPendingSubmit(null);
          }}
        >
          <DialogContent
            className="z-[100] max-w-md border-gray-200 bg-white p-6"
            aria-describedby={undefined}
          >
            <h2
              id="pedido-telefono-confirm-title"
              className="text-xl font-bold text-gray-900"
            >
              Teléfono de entrega
            </h2>
            <p className="mt-3 text-sm text-gray-600">
              El número de celular no fue digitado o no tiene 8 dígitos.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmTelefonoOpen(false);
                  setPendingSubmit(null);
                }}
              >
                Volver
              </Button>
              <Button
                type="button"
                className="bg-[#50C878] text-white hover:bg-[#3aa85c]"
                onClick={() => {
                  if (pendingSubmit) {
                    setConfirmTelefonoOpen(false);
                    onSubmit(pendingSubmit);
                    setPendingSubmit(null);
                  }
                }}
              >
                Sí, grabar pedido
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Dialog>
  );
}
