export type Perfil = {
  id: number;
  tipoCuenta: 'Cliente' | 'Empleado' | 'Dueno';
  nombre: string;
  apellido: string;
  email: string;
};

export type Sesion = { accessToken: string; perfil: Perfil };

export type Playa = {
  id: number;
  nombre: string;
  direccion: string;
  ciudad: string;
  fotoUrl?: string | null;
  telefono: string;
  horaApertura: string;
  horaCierre: string;
  capacidad: number;
  permiteReservas: boolean;
  abierta24Horas: boolean;
  cocherasConfiguradas: number;
};

export type Reserva = {
  id: number;
  ingreso: string;
  salidaEstimada: string;
  montoEstimado: string | null;
  montoSena: string;
  vencePagoSena: string | null;
  estado: string;
  cochera: { id: number; numero: string; tipoVehiculo: string; idPlaya: number };
  vehiculo: { id: number; patente: string; modelo: string; tipo: string };
  pagos?: Pago[];
};

export type Vehiculo = { id: number; patente: string; modelo: string; tipo: string };
export type Pago = { id: number; monto: string; metodo: string; estado: string; fechaPago: string };
export type Estadia = {
  id: number;
  fechaIngreso: string;
  fechaSalida: string | null;
  patente: string | null;
  idVehiculo: number | null;
  montoTotal: string | null;
  estado: string;
  cochera: { id: number; numero: string; idPlaya: number; playa: { nombre: string; direccion: string } };
  pagos: Pago[];
};
export type CocheraDisponibleCiudad = {
  id: number;
  numero: string;
  tipoVehiculo: string;
  ubicacion: string;
  playa: Pick<Playa, 'id' | 'nombre' | 'direccion' | 'ciudad' | 'telefono' | 'horaApertura' | 'horaCierre' | 'abierta24Horas' | 'permiteReservas' | 'capacidad' | 'fotoUrl'>;
};
export type Notificacion = {
  id: number;
  titulo: string;
  mensaje: string;
  tipo: string;
  fechaEnvio: string;
  leida: boolean;
  reserva: { id: number; ingreso: string; estado: string } | null;
};

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { ...options, headers });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof body?.message === 'string'
      ? body.message
      : Array.isArray(body?.message) ? body.message.join('. ') : 'No se pudo completar la operación.';
    throw new Error(message);
  }
  return body as T;
}

export function dinero(value: string | number | null | undefined): string {
  if (value == null) return '—';
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(value));
}

export function fechaHora(value: string): string {
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
