import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EstadoPago, EstadoReserva, MetodoPago, Prisma, TipoVehiculo } from '@prisma/client';
import { AuthorizationService } from '../auth/authorization.service';
import { DatosToken } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { calcularImporte } from '../tarifas/calculadora-tarifas';
import { CrearReservaDto } from './dto/crear-reserva.dto';
import { PagarSenaDto, ResultadoPagoSimulado } from './dto/pagar-sena.dto';

const MINUTO_MS = 60_000;
const PLAZO_SENA_MS = 10 * MINUTO_MS;
const ZONA_HORARIA = 'America/Argentina/Buenos_Aires';
const CAMPOS_RESERVA = {
  id: true,
  fechaReserva: true,
  ingreso: true,
  salidaEstimada: true,
  montoEstimado: true,
  porcentajeSena: true,
  montoSena: true,
  vencePagoSena: true,
  estado: true,
  cochera: { select: { id: true, numero: true, tipoVehiculo: true, idPlaya: true } },
  vehiculo: { select: { id: true, patente: true, modelo: true, tipo: true } },
  pagos: { select: { id: true, fechaPago: true, monto: true, metodo: true, estado: true } },
} as const;

@Injectable()
export class ReservasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async cotizar(identity: DatosToken, dto: CrearReservaDto) {
    if (identity.tipoCuenta !== 'Cliente') throw new ForbiddenException('Solo un cliente puede solicitar un presupuesto de reserva');
    const ingreso = new Date(dto.ingreso);
    const salida = new Date(dto.salidaEstimada);
    const ahora = new Date();
    if (!Number.isFinite(ingreso.getTime()) || !Number.isFinite(salida.getTime())) {
      throw new UnprocessableEntityException('Las fechas de la reserva no son válidas');
    }

    const cochera = await this.prisma.cochera.findUnique({
      where: { id: dto.cocheraId },
      select: {
        id: true, numero: true, estado: true, tipoVehiculo: true, idPlaya: true,
        playa: { select: {
          permiteReservas: true, abierta24Horas: true, horaApertura: true, horaCierre: true,
          requiereSena: true, porcentajeSena: true, anticipacionMinimaMinutos: true,
          anticipacionMaximaDias: true, duracionMinimaMinutos: true,
          duracionMaximaMinutos: true, margenReservasMinutos: true,
        } },
      },
    });
    if (!cochera) throw new NotFoundException('Cochera no encontrada');
    if (!cochera.playa.permiteReservas) throw new ConflictException('Esta playa no acepta reservas');
    if (cochera.estado !== 'Disponible') throw new ConflictException('La cochera no está disponible');

    const vehiculo = await this.prisma.vehiculo.findFirst({
      where: { id: dto.vehiculoId, idUsuario: identity.idCuenta }, select: { id: true, tipo: true },
    });
    if (!vehiculo) throw new ForbiddenException('El vehículo no pertenece a tu cuenta');
    if (vehiculo.tipo !== cochera.tipoVehiculo) throw new UnprocessableEntityException('El tipo de vehículo no corresponde a esta cochera');

    const duracionMinutos = Math.ceil((salida.getTime() - ingreso.getTime()) / MINUTO_MS);
    const config = cochera.playa;
    if (duracionMinutos <= 0) throw new UnprocessableEntityException('La salida debe ser posterior al ingreso');
    if (duracionMinutos < config.duracionMinimaMinutos || duracionMinutos > config.duracionMaximaMinutos) {
      throw new UnprocessableEntityException('La duración no respeta los límites configurados por el parking');
    }
    if (ingreso.getTime() < ahora.getTime() + config.anticipacionMinimaMinutos * MINUTO_MS) {
      throw new UnprocessableEntityException('El horario de ingreso no respeta la anticipación mínima');
    }
    if (ingreso.getTime() > ahora.getTime() + config.anticipacionMaximaDias * 24 * 60 * MINUTO_MS) {
      throw new UnprocessableEntityException('El horario supera la anticipación máxima del parking');
    }
    this.validarHorarioDeAtencion(ingreso, salida, config);

    const margen = config.margenReservasMinutos * MINUTO_MS;
    const conflicto = await this.prisma.reserva.findFirst({
      where: {
        idCochera: cochera.id,
        estado: { in: [EstadoReserva.Pendiente, EstadoReserva.Confirmada] },
        OR: [
          { estado: EstadoReserva.Confirmada },
          { estado: EstadoReserva.Pendiente, vencePagoSena: { gt: ahora } },
        ],
        ingreso: { lt: new Date(salida.getTime() + margen) },
        salidaEstimada: { gt: new Date(ingreso.getTime() - margen) },
      },
      select: { id: true },
    });
    if (conflicto) throw new ConflictException('La cochera ya está reservada en ese horario');

    const montoEstimado = await this.prisma.$transaction((tx) =>
      this.calcularPresupuesto(tx, cochera.idPlaya, vehiculo.tipo, ingreso, duracionMinutos),
    );
    const porcentajeSena = config.requiereSena ? config.porcentajeSena : null;
    if (config.requiereSena && !porcentajeSena) {
      throw new UnprocessableEntityException('El parking exige seña pero no tiene configurado el porcentaje');
    }
    const montoSena = porcentajeSena
      ? montoEstimado.mul(porcentajeSena).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      : new Prisma.Decimal(0);
    return {
      cochera: { id: cochera.id, numero: cochera.numero },
      ingreso, salidaEstimada: salida, montoEstimado,
      porcentajeSena, montoSena,
    };
  }

  async crear(identity: DatosToken, dto: CrearReservaDto) {
    const ingreso = new Date(dto.ingreso);
    const salida = new Date(dto.salidaEstimada);
    const ahora = new Date();
    if (!Number.isFinite(ingreso.getTime()) || !Number.isFinite(salida.getTime())) {
      throw new UnprocessableEntityException('Las fechas de la reserva no son válidas');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_cochera FROM Cochera WHERE id_cochera = ${dto.cocheraId} FOR UPDATE`;
      const cochera = await tx.cochera.findUnique({
        where: { id: dto.cocheraId },
        select: {
          id: true, numero: true, estado: true, tipoVehiculo: true, idPlaya: true,
          playa: {
            select: {
              permiteReservas: true, abierta24Horas: true, horaApertura: true, horaCierre: true,
              requiereSena: true, porcentajeSena: true, anticipacionMinimaMinutos: true,
              anticipacionMaximaDias: true, duracionMinimaMinutos: true,
              duracionMaximaMinutos: true, margenReservasMinutos: true,
            },
          },
        },
      });
      if (!cochera) throw new NotFoundException('Cochera no encontrada');
      if (!cochera.playa.permiteReservas) throw new ConflictException('Esta playa no acepta reservas');
      if (cochera.estado !== 'Disponible') throw new ConflictException('La cochera no está disponible');

      const vehiculo = await tx.vehiculo.findFirst({
        where: { id: dto.vehiculoId, idUsuario: identity.idCuenta },
        select: { id: true, tipo: true },
      });
      if (!vehiculo) throw new ForbiddenException('El vehículo no pertenece a tu cuenta');
      if (vehiculo.tipo !== cochera.tipoVehiculo) {
        throw new UnprocessableEntityException('El tipo de vehículo no corresponde a esta cochera');
      }

      const duracionMinutos = Math.ceil((salida.getTime() - ingreso.getTime()) / MINUTO_MS);
      if (duracionMinutos <= 0) throw new UnprocessableEntityException('La salida debe ser posterior al ingreso');
      const config = cochera.playa;
      if (duracionMinutos < config.duracionMinimaMinutos || duracionMinutos > config.duracionMaximaMinutos) {
        throw new UnprocessableEntityException('La duración no respeta los límites configurados por el parking');
      }
      if (ingreso.getTime() < ahora.getTime() + config.anticipacionMinimaMinutos * MINUTO_MS) {
        throw new UnprocessableEntityException('El horario de ingreso no respeta la anticipación mínima');
      }
      if (ingreso.getTime() > ahora.getTime() + config.anticipacionMaximaDias * 24 * 60 * MINUTO_MS) {
        throw new UnprocessableEntityException('El horario supera la anticipación máxima del parking');
      }
      this.validarHorarioDeAtencion(ingreso, salida, config);

      await tx.reserva.updateMany({
        where: {
          idCochera: cochera.id,
          estado: EstadoReserva.Pendiente,
          vencePagoSena: { lte: ahora },
        },
        data: { estado: EstadoReserva.Vencida },
      });
      const margen = config.margenReservasMinutos * MINUTO_MS;
      const conflicto = await tx.reserva.findFirst({
        where: {
          idCochera: cochera.id,
          estado: { in: [EstadoReserva.Pendiente, EstadoReserva.Confirmada] },
          ingreso: { lt: new Date(salida.getTime() + margen) },
          salidaEstimada: { gt: new Date(ingreso.getTime() - margen) },
        },
        select: { id: true },
      });
      if (conflicto) throw new ConflictException('La cochera ya está reservada en ese horario');

      const montoEstimado = await this.calcularPresupuesto(tx, cochera.idPlaya, vehiculo.tipo, ingreso, duracionMinutos);
      const porcentajeSena = config.requiereSena ? config.porcentajeSena : null;
      if (config.requiereSena && !porcentajeSena) {
        throw new UnprocessableEntityException('El parking exige seña pero no tiene configurado el porcentaje');
      }
      const montoSena = porcentajeSena
        ? montoEstimado.mul(porcentajeSena).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : new Prisma.Decimal(0);
      const vencePagoSena = porcentajeSena ? new Date(ahora.getTime() + PLAZO_SENA_MS) : null;

      const reserva = await tx.reserva.create({
        data: {
          ingreso,
          salidaEstimada: salida,
          montoEstimado,
          porcentajeSena,
          montoSena,
          vencePagoSena,
          estado: porcentajeSena ? EstadoReserva.Pendiente : EstadoReserva.Confirmada,
          idUsuario: identity.idCuenta,
          idVehiculo: vehiculo.id,
          idCochera: cochera.id,
        },
        select: CAMPOS_RESERVA,
      });
      if (!porcentajeSena) {
        await tx.notificacion.create({
          data: {
            titulo: 'Reserva confirmada',
            mensaje: `Tu reserva para la cochera ${cochera.numero} quedó confirmada.`,
            tipo: 'ReservaConfirmada', fechaEnvio: new Date(),
            idUsuario: identity.idCuenta, idReserva: reserva.id,
          },
        });
      }
      return reserva;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listarPropias(identity: DatosToken) {
    return this.prisma.reserva.findMany({
      where: { idUsuario: identity.idCuenta },
      select: CAMPOS_RESERVA,
      orderBy: { ingreso: 'desc' },
    });
  }

  async detallePropia(identity: DatosToken, id: number) {
    await this.authorization.assertClienteOwnsReservation(identity, id);
    const reserva = await this.prisma.reserva.findUnique({ where: { id }, select: CAMPOS_RESERVA });
    if (!reserva) throw new NotFoundException('Reserva no encontrada');
    return reserva;
  }

  async pagarSena(identity: DatosToken, id: number, dto: PagarSenaDto) {
    await this.authorization.assertClienteOwnsReservation(identity, id);
    const resultado = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_reserva FROM Reserva WHERE id_reserva = ${id} FOR UPDATE`;
      const reserva = await tx.reserva.findUnique({
        where: { id },
        select: {
          estado: true, vencePagoSena: true, montoSena: true,
          idUsuario: true, idCochera: true, cochera: { select: { numero: true } },
        },
      });
      if (!reserva) throw new NotFoundException('Reserva no encontrada');
      if (reserva.estado !== EstadoReserva.Pendiente) throw new ConflictException('La reserva no está pendiente de pago');
      if (!reserva.vencePagoSena || reserva.vencePagoSena <= new Date()) {
        await tx.reserva.update({ where: { id }, data: { estado: EstadoReserva.Vencida } });
        await tx.notificacion.create({
          data: {
            titulo: 'Reserva vencida',
            mensaje: `La reserva de la cochera ${reserva.cochera.numero} venció porque no se pagó la seña dentro del plazo.`,
            tipo: 'ReservaVencida', fechaEnvio: new Date(),
            idUsuario: reserva.idUsuario, idReserva: id,
          },
        });
        return { expirado: true as const };
      }

      const aprobado = dto.resultado === ResultadoPagoSimulado.Aprobado;
      await tx.pago.create({
        data: {
          fechaPago: new Date(), monto: reserva.montoSena,
          metodo: dto.metodo ?? MetodoPago.MercadoPago,
          estado: aprobado ? EstadoPago.Aprobado : EstadoPago.Rechazado,
          idReserva: id,
        },
      });
      if (aprobado) {
        await tx.reserva.update({ where: { id }, data: { estado: EstadoReserva.Confirmada } });
        await tx.notificacion.create({
          data: {
            titulo: 'Reserva confirmada',
            mensaje: `Tu seña fue acreditada y la reserva de la cochera ${reserva.cochera.numero} quedó confirmada.`,
            tipo: 'ReservaConfirmada', fechaEnvio: new Date(),
            idUsuario: reserva.idUsuario, idReserva: id,
          },
        });
      }
      return {
        expirado: false as const,
        mensaje: aprobado ? 'Pago simulado aprobado; reserva confirmada' : 'Pago simulado rechazado; puedes reintentar dentro del plazo',
        resultado: dto.resultado,
        reserva: await tx.reserva.findUnique({ where: { id }, select: CAMPOS_RESERVA }),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (resultado.expirado) throw new GoneException('Venció el plazo de 10 minutos para pagar la seña');
    return resultado;
  }

  async cancelarPropia(identity: DatosToken, id: number) {
    await this.authorization.assertClienteOwnsReservation(identity, id);
    return this.cancelar(id, undefined);
  }

  async listarPlaya(identity: DatosToken, playaId: number) {
    await this.exigirAccesoPlaya(identity, playaId);
    return this.prisma.reserva.findMany({
      where: { cochera: { idPlaya: playaId } },
      select: { ...CAMPOS_RESERVA, usuario: { select: { id: true, nombre: true, apellido: true, email: true } } },
      orderBy: { ingreso: 'asc' },
    });
  }

  async cancelarPorPlaya(identity: DatosToken, playaId: number, id: number) {
    await this.exigirAccesoPlaya(identity, playaId);
    const reserva = await this.prisma.reserva.findFirst({ where: { id, cochera: { idPlaya: playaId } }, select: { id: true } });
    if (!reserva) throw new NotFoundException('Reserva no encontrada en esta playa');
    return this.cancelar(id, 'Parking');
  }

  private async cancelar(id: number, canceladoPor: 'Parking' | undefined) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_reserva FROM Reserva WHERE id_reserva = ${id} FOR UPDATE`;
      const reserva = await tx.reserva.findUnique({
        where: { id },
        select: {
          estado: true, idUsuario: true,
          cochera: { select: { numero: true } },
          pagos: { where: { estado: EstadoPago.Aprobado }, select: { id: true } },
        },
      });
      if (!reserva) throw new NotFoundException('Reserva no encontrada');
      if (reserva.estado !== EstadoReserva.Pendiente && reserva.estado !== EstadoReserva.Confirmada) {
        throw new ConflictException('La reserva ya no se puede cancelar');
      }
      await tx.reserva.update({ where: { id }, data: { estado: EstadoReserva.Cancelada } });
      const devolucionSimulada = canceladoPor === 'Parking' && reserva.pagos.length > 0;
      if (devolucionSimulada) {
        await tx.pago.updateMany({ where: { idReserva: id, estado: EstadoPago.Aprobado }, data: { estado: EstadoPago.Cancelado } });
      }
      const porParking = canceladoPor === 'Parking';
      await tx.notificacion.create({
        data: {
          titulo: 'Reserva cancelada',
          mensaje: porParking
            ? `El parking canceló tu reserva de la cochera ${reserva.cochera.numero}.${devolucionSimulada ? ' Se registró una devolución simulada completa.' : ''}`
            : `Cancelaste tu reserva de la cochera ${reserva.cochera.numero}. Según la política acordada no corresponde devolución.`,
          tipo: porParking ? 'ReservaCanceladaParking' : 'ReservaCanceladaCliente',
          fechaEnvio: new Date(), idUsuario: reserva.idUsuario, idReserva: id,
        },
      });
      return {
        mensaje: canceladoPor === 'Parking' ? 'Reserva cancelada por el parking' : 'Reserva cancelada; según la política acordada no corresponde devolución',
        devolucionSimulada,
        reserva: await tx.reserva.findUnique({ where: { id }, select: CAMPOS_RESERVA }),
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async calcularPresupuesto(
    tx: Prisma.TransactionClient,
    playaId: number,
    tipo: TipoVehiculo,
    ingreso: Date,
    duracionMinutos: number,
  ): Promise<Prisma.Decimal> {
    const tarifas = await tx.tarifa.findMany({
      where: { idPlaya: playaId, tipoVehiculo: tipo, horaInicio: { not: null }, horaFin: { not: null } },
      select: { horaInicio: true, horaFin: true, precioHora: true, precioFraccion15: true },
    });
    return calcularImporte(tarifas, ingreso, duracionMinutos);
  }

  private validarHorarioDeAtencion(
    ingreso: Date,
    salida: Date,
    config: { abierta24Horas: boolean; horaApertura: Date; horaCierre: Date },
  ) {
    if (config.abierta24Horas) return;
    const apertura = this.minutoHora(config.horaApertura);
    const cierre = this.minutoHora(config.horaCierre);
    const inicio = this.minutoDelDia(ingreso);
    const fin = this.minutoDelDia(salida);
    const duracion = Math.ceil((salida.getTime() - ingreso.getTime()) / MINUTO_MS);
    const restante = apertura < cierre
      ? inicio >= apertura && inicio < cierre ? cierre - inicio : -1
      : inicio >= apertura ? 1440 - inicio + cierre : inicio < cierre ? cierre - inicio : -1;
    if (restante < 0 || duracion > restante || (apertura < cierre && this.fechaLocal(ingreso) !== this.fechaLocal(salida))) {
      throw new UnprocessableEntityException('La reserva debe estar dentro del horario de atención');
    }
  }

  private minutoHora(fecha: Date): number { return fecha.getUTCHours() * 60 + fecha.getUTCMinutes(); }

  private minutoDelDia(fecha: Date): number {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(fecha);
    return Number(parts.find((part) => part.type === 'hour')?.value) * 60 +
      Number(parts.find((part) => part.type === 'minute')?.value);
  }

  private fechaLocal(fecha: Date): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(fecha);
  }

  private async exigirAccesoPlaya(identity: DatosToken, playaId: number) {
    if (identity.tipoCuenta === 'Dueno') {
      await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    } else if (identity.tipoCuenta === 'Empleado') {
      await this.authorization.assertEmpleadoAssignedToPlaya(identity, playaId);
    } else {
      throw new ForbiddenException('No tienes permisos para administrar reservas');
    }
  }
}
