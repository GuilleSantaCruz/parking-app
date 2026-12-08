import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../auth/authorization.service';
import { DatosToken } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ActualizarCocheraDto } from './dto/actualizar-cochera.dto';
import { CrearCocheraDto } from './dto/crear-cochera.dto';
import { ListaCocherasQueryDto } from './dto/lista-cocheras-query.dto';
import { DisponibilidadReservaDto } from './dto/disponibilidad-reserva.dto';

@Injectable()
export class CocherasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async disponibles(playaId: number, pagina: ListaCocherasQueryDto) {
    await this.exigirPlaya(playaId);
    return this.listadoPaginado(playaId, 'Disponible', pagina);
  }

  async mapaPublico(playaId: number) {
    await this.exigirPlaya(playaId);
    return this.prisma.cochera.findMany({
      where: { idPlaya: playaId },
      orderBy: { numero: 'asc' },
      select: { id: true, numero: true, tipoVehiculo: true, estado: true, ubicacion: true },
    });
  }

  async disponiblesParaReserva(playaId: number, consulta: DisponibilidadReservaDto) {
    const ingreso = new Date(consulta.ingreso);
    const salida = new Date(consulta.salidaEstimada);
    if (!Number.isFinite(ingreso.getTime()) || !Number.isFinite(salida.getTime()) || salida <= ingreso) {
      throw new ConflictException('El intervalo de reserva no es válido');
    }
    const playa = await this.prisma.playaEstacionamiento.findUnique({
      where: { id: playaId },
      select: {
        id: true, permiteReservas: true, margenReservasMinutos: true,
        abierta24Horas: true, horaApertura: true, horaCierre: true,
        duracionMinimaMinutos: true, duracionMaximaMinutos: true,
        anticipacionMinimaMinutos: true, anticipacionMaximaDias: true,
      },
    });
    if (!playa) throw new NotFoundException('Playa no encontrada');
    if (!playa.permiteReservas) return [];
    const duracion = Math.ceil((salida.getTime() - ingreso.getTime()) / 60_000);
    if (duracion < playa.duracionMinimaMinutos || duracion > playa.duracionMaximaMinutos) return [];
    const ahora = Date.now();
    if (ingreso.getTime() < ahora + playa.anticipacionMinimaMinutos * 60_000 ||
        ingreso.getTime() > ahora + playa.anticipacionMaximaDias * 24 * 60 * 60_000) return [];
    if (!playa.abierta24Horas && !this.dentroDeHorario(ingreso, salida, playa.horaApertura, playa.horaCierre)) {
      throw new UnprocessableEntityException('El intervalo está fuera del horario de atención de la playa');
    }

    const margen = playa.margenReservasMinutos * 60_000;
    return this.prisma.cochera.findMany({
      where: {
        idPlaya: playaId,
        estado: 'Disponible',
        ...(consulta.tipoVehiculo ? { tipoVehiculo: consulta.tipoVehiculo } : {}),
        reservas: {
          none: {
            estado: { in: ['Pendiente', 'Confirmada'] },
            OR: [
              { estado: 'Confirmada' },
              { estado: 'Pendiente', vencePagoSena: { gt: new Date() } },
            ],
            ingreso: { lt: new Date(salida.getTime() + margen) },
            salidaEstimada: { gt: new Date(ingreso.getTime() - margen) },
          },
        },
      },
      orderBy: { id: 'asc' },
      select: { id: true, numero: true, tipoVehiculo: true, estado: true, ubicacion: true },
    });
  }

  async listar(identity: DatosToken, playaId: number, pagina: ListaCocherasQueryDto) {
    await this.exigirAccesoPlaya(identity, playaId);
    return this.listadoPaginado(playaId, undefined, pagina);
  }

  private async listadoPaginado(
    playaId: number,
    estado: 'Disponible' | undefined,
    pagina: ListaCocherasQueryDto,
  ) {
    if (pagina.cursor !== undefined) {
      const cursorValido = await this.prisma.cochera.findFirst({
        where: { id: pagina.cursor, idPlaya: playaId },
        select: { id: true },
      });
      if (!cursorValido) throw new NotFoundException('Cursor de cochera no encontrado en esta playa');
    }
    const rows = await this.prisma.cochera.findMany({
      where: { idPlaya: playaId, ...(estado !== undefined ? { estado } : {}) },
      ...(pagina.cursor !== undefined
        ? { cursor: { id: pagina.cursor }, skip: 1 }
        : {}),
      take: pagina.limite + 1,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        numero: true,
        tipoVehiculo: true,
        estado: true,
        ubicacion: true,
        tarifa: { select: { id: true, descripcion: true, precioHora: true } },
      },
    });
    const hayMas = rows.length > pagina.limite;
    const data = hayMas ? rows.slice(0, pagina.limite) : rows;
    return {
      data,
      paginacion: {
        limite: pagina.limite,
        cursorSiguiente: hayMas ? data[data.length - 1]?.id ?? null : null,
        hayMas,
      },
    };
  }

  async detalle(identity: DatosToken, playaId: number, id: number) {
    await this.exigirAccesoPlaya(identity, playaId);
    const cochera = await this.prisma.cochera.findFirst({
      where: { id, idPlaya: playaId },
      select: this.camposPublicos(),
    });
    if (!cochera) throw new NotFoundException('Cochera no encontrada en esta playa');
    return cochera;
  }

  async crear(identity: DatosToken, playaId: number, dto: CrearCocheraDto) {
    await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id_playa FROM PlayaEstacionamiento WHERE id_playa = ${playaId} FOR UPDATE`;
          const playa = await tx.playaEstacionamiento.findUnique({
            where: { id: playaId },
            select: { capacidad: true },
          });
          if (!playa) throw new NotFoundException('Playa no encontrada');
          const total = await tx.cochera.count({ where: { idPlaya: playaId } });
          if (total >= playa.capacidad) {
            throw new ConflictException('La capacidad declarada de la playa ya está completa');
          }
          if (dto.tarifaId !== undefined) {
            const tarifa = await tx.tarifa.findFirst({
              where: { id: dto.tarifaId, idPlaya: playaId },
              select: { id: true },
            });
            if (!tarifa) throw new ConflictException('La tarifa debe pertenecer a la misma playa');
          }
          return tx.cochera.create({
            data: {
              numero: dto.numero,
              tipoVehiculo: dto.tipoVehiculo,
              ubicacion: dto.ubicacion,
              idPlaya: playaId,
              ...(dto.tarifaId !== undefined ? { idTarifa: dto.tarifaId } : {}),
            },
            select: this.camposPublicos(),
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (this.esDuplicado(error)) {
        throw new ConflictException('El número de cochera ya existe en esta playa');
      }
      throw error;
    }
  }

  async actualizar(
    identity: DatosToken,
    playaId: number,
    id: number,
    dto: ActualizarCocheraDto,
  ) {
    await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id_cochera FROM Cochera WHERE id_cochera = ${id} AND id_playa = ${playaId} FOR UPDATE`;
          const actual = await tx.cochera.findFirst({
            where: { id, idPlaya: playaId },
            select: { id: true, estado: true },
          });
          if (!actual) throw new NotFoundException('Cochera no encontrada en esta playa');

          if (dto.tarifaId !== undefined) {
            const tarifa = await tx.tarifa.findFirst({
              where: { id: dto.tarifaId, idPlaya: playaId },
              select: { id: true },
            });
            if (!tarifa) throw new ConflictException('La tarifa debe pertenecer a la misma playa');
          }

          const estadiaActiva = await tx.estadia.findFirst({
            where: { idCochera: id, estado: 'Activa' },
            select: { id: true },
          });
          if (
            estadiaActiva &&
            ((dto.estado !== undefined && dto.estado !== actual.estado) ||
              dto.tarifaId !== undefined)
          ) {
            throw new ConflictException(
              'No se puede cambiar estado o tarifa de una cochera con estadía activa',
            );
          }

          return tx.cochera.update({
            where: { id },
            data: {
              ...(dto.numero !== undefined ? { numero: dto.numero } : {}),
              ...(dto.tipoVehiculo !== undefined ? { tipoVehiculo: dto.tipoVehiculo } : {}),
              ...(dto.ubicacion !== undefined ? { ubicacion: dto.ubicacion } : {}),
              ...(dto.tarifaId !== undefined ? { idTarifa: dto.tarifaId } : {}),
              ...(dto.estado !== undefined ? { estado: dto.estado } : {}),
            },
            select: this.camposPublicos(),
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (this.esDuplicado(error)) {
        throw new ConflictException('El número de cochera ya existe en esta playa');
      }
      throw error;
    }
  }

  private async exigirAccesoPlaya(identity: DatosToken, playaId: number) {
    if (identity.tipoCuenta === 'Dueno') {
      await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    } else {
      await this.authorization.assertEmpleadoAssignedToPlaya(identity, playaId);
    }
  }

  private async exigirPlaya(playaId: number): Promise<void> {
    const playa = await this.prisma.playaEstacionamiento.findUnique({
      where: { id: playaId },
      select: { id: true },
    });
    if (!playa) throw new NotFoundException('Playa no encontrada');
  }

  private camposPublicos() {
    return {
      id: true,
      numero: true,
      tipoVehiculo: true,
      estado: true,
      ubicacion: true,
      idPlaya: true,
      idTarifa: true,
      tarifa: { select: { id: true, descripcion: true, precioHora: true } },
    } as const;
  }

  private esDuplicado(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }

  private dentroDeHorario(ingreso: Date, salida: Date, aperturaFecha: Date, cierreFecha: Date): boolean {
    const minutoDelDia = (fecha: Date) => {
      const partes = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).formatToParts(fecha);
      return Number(partes.find((parte) => parte.type === 'hour')?.value) * 60 +
        Number(partes.find((parte) => parte.type === 'minute')?.value);
    };
    const fechaLocal = (fecha: Date) => new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(fecha);
    const apertura = aperturaFecha.getUTCHours() * 60 + aperturaFecha.getUTCMinutes();
    const cierre = cierreFecha.getUTCHours() * 60 + cierreFecha.getUTCMinutes();
    const inicio = minutoDelDia(ingreso);
    const fin = minutoDelDia(salida);
    const duracion = Math.ceil((salida.getTime() - ingreso.getTime()) / 60_000);
    const restante = apertura < cierre
      ? inicio >= apertura && inicio < cierre ? cierre - inicio : -1
      : inicio >= apertura ? 1440 - inicio + cierre : inicio < cierre ? cierre - inicio : -1;
    return restante >= 0 && duracion <= restante && (apertura >= cierre || fechaLocal(ingreso) === fechaLocal(salida));
  }
}
