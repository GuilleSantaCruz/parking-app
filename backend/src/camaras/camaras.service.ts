import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoReserva, EstadoEstadia, EstadoPago, MetodoPago, Prisma } from '@prisma/client';
import { AuthorizationService } from '../auth/authorization.service';
import { DatosToken } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { RevisarPatenteDto, SimularIngresoDto } from './dto/simular-ingreso.dto';
import { PagarEstadiaDto, SimularEgresoDto } from './dto/procesar-egreso.dto';
import { ResultadoPagoSimulado } from '../reservas/dto/pagar-sena.dto';
import { calcularImporte } from '../tarifas/calculadora-tarifas';

const CONFIANZA_MINIMA = 0.8;

@Injectable()
export class CamarasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async simularIngresoCliente(identity: DatosToken, playaId: number, vehiculoId: number, cocheraId: number) {
    if (identity.tipoCuenta !== 'Cliente') throw new ForbiddenException('Esta simulación es solo para clientes');
    const vehiculo = await this.prisma.vehiculo.findFirst({
      where: { id: vehiculoId, idUsuario: identity.idCuenta },
      select: { patente: true },
    });
    if (!vehiculo) throw new NotFoundException('Vehículo no encontrado en tu cuenta');
    return this.simularIngreso(identity, playaId, {
      cocheraId, patente: vehiculo.patente, confianza: 1, identificadorCamara: 'SIMULADOR-APP',
    }, true);
  }

  async simularIngreso(identity: DatosToken, playaId: number, dto: SimularIngresoDto, clientePropio = false) {
    if (!clientePropio) await this.exigirAcceso(identity, playaId);
    const ahora = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_cochera FROM Cochera WHERE id_cochera = ${dto.cocheraId} AND id_playa = ${playaId} FOR UPDATE`;
      const cochera = await tx.cochera.findFirst({
        where: { id: dto.cocheraId, idPlaya: playaId },
        select: { id: true, estado: true, tipoVehiculo: true },
      });
      if (!cochera) throw new NotFoundException('Cochera no encontrada en esta playa');
      if (cochera.estado === 'FueraDeServicio') throw new ConflictException('La cochera está fuera de servicio');
      const estadiaExistente = await tx.estadia.findFirst({
        where: { idCochera: cochera.id, estado: EstadoEstadia.Activa },
        select: { id: true },
      });
      if (estadiaExistente) throw new ConflictException('La cochera ya tiene una estadía activa');

      const patente = dto.patente ?? null;
      const lecturaConfiable = Boolean(patente && dto.confianza >= CONFIANZA_MINIMA);
      const estadiaPatente = patente ? await tx.estadia.findFirst({
        where: { patente, estado: EstadoEstadia.Activa },
        select: { id: true },
      }) : null;
      if (estadiaPatente) throw new ConflictException('Ya existe una estadía activa para esa patente');

      const vehiculo = lecturaConfiable
        ? await tx.vehiculo.findUnique({ where: { patente: patente! }, select: { id: true, idUsuario: true, tipo: true } })
        : null;
      if (vehiculo && vehiculo.tipo !== cochera.tipoVehiculo) {
        throw new ConflictException('El tipo de vehículo no corresponde a esta cochera');
      }
      const tolerancia = await tx.playaEstacionamiento.findUnique({
        where: { id: playaId }, select: { toleranciaLlegadaMinutos: true },
      });
      const margenLlegada = (tolerancia?.toleranciaLlegadaMinutos ?? 15) * 60_000;
      const reservaEnHorario = lecturaConfiable ? await tx.reserva.findFirst({
        where: {
          idCochera: cochera.id,
          estado: EstadoReserva.Confirmada,
          ingreso: {
            gte: new Date(ahora.getTime() - margenLlegada),
            lte: new Date(ahora.getTime() + margenLlegada),
          },
          salidaEstimada: { gt: ahora },
        },
        orderBy: { ingreso: 'asc' },
        select: { id: true, idVehiculo: true },
      }) : null;
      const reservaCoincidente = reservaEnHorario && reservaEnHorario.idVehiculo === vehiculo?.id
        ? reservaEnHorario
        : null;
      const conflictoReserva = Boolean(reservaEnHorario && !reservaCoincidente);
      const requiereRevision = !lecturaConfiable;
      const estadia = await tx.estadia.create({
        data: {
          fechaIngreso: ahora,
          patente,
          confianzaPatente: new Prisma.Decimal(dto.confianza.toFixed(4)),
          requiereRevision,
          identificadorCamara: dto.identificadorCamara,
          idUsuario: lecturaConfiable ? vehiculo?.idUsuario ?? null : null,
          idVehiculo: lecturaConfiable ? vehiculo?.id ?? null : null,
          idCochera: cochera.id,
          idEmpleado: identity.tipoCuenta === 'Empleado' ? identity.idCuenta : null,
        },
        select: {
          id: true, fechaIngreso: true, patente: true, confianzaPatente: true,
          requiereRevision: true, identificadorCamara: true, estado: true,
          cochera: { select: { id: true, numero: true, idPlaya: true } },
          usuario: { select: { id: true, nombre: true, apellido: true } },
        },
      });

      await tx.cochera.update({ where: { id: cochera.id }, data: { estado: 'Ocupado' } });
      if (reservaCoincidente) {
        await tx.reserva.update({ where: { id: reservaCoincidente.id }, data: { estado: EstadoReserva.Utilizada } });
      }
      if (lecturaConfiable && vehiculo?.idUsuario) {
        await tx.notificacion.create({
          data: {
            titulo: 'Estadía iniciada',
            mensaje: `La patente ${patente} inició una estadía en la cochera ${estadia.cochera.numero}.`,
            tipo: 'EstadiaIniciada', fechaEnvio: ahora, idUsuario: vehiculo.idUsuario,
          },
        });
      }
      return {
        mensaje: lecturaConfiable
          ? 'Ingreso confirmado automáticamente por la cámara'
          : 'La cochera se ocupó; el personal debe confirmar el ingreso y la patente',
        requiereRevision,
        reservaUtilizada: Boolean(reservaCoincidente),
        conflictoReserva,
        advertenciaVerificacionFisica: 'La cámara puede equivocarse. Verificá físicamente que la cochera esté ocupada.',
        estadia,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listarPendientesConfirmacion(identity: DatosToken, playaId: number) {
    await this.exigirAcceso(identity, playaId);
    return this.prisma.estadia.findMany({
      where: { estado: EstadoEstadia.Activa, requiereRevision: true, cochera: { idPlaya: playaId } },
      select: {
        id: true, fechaIngreso: true, patente: true, confianzaPatente: true,
        identificadorCamara: true,
        cochera: { select: { id: true, numero: true, ubicacion: true } },
      },
      orderBy: { fechaIngreso: 'asc' },
    });
  }

  async simularEgresoCliente(identity: DatosToken, playaId: number, vehiculoId: number) {
    if (identity.tipoCuenta !== 'Cliente') throw new ForbiddenException('Esta simulación es solo para clientes');
    const estadia = await this.prisma.estadia.findFirst({
      where: { idUsuario: identity.idCuenta, idVehiculo: vehiculoId, estado: EstadoEstadia.Activa, cochera: { idPlaya: playaId } },
      select: { patente: true, idCochera: true },
    });
    if (!estadia?.patente) throw new NotFoundException('No hay una estadía activa de ese vehículo en esta playa');
    return this.simularEgreso(identity, playaId, {
      cocheraId: estadia.idCochera, patente: estadia.patente, confianza: 1, identificadorCamara: 'SIMULADOR-APP',
    }, true);
  }

  async simularEgreso(identity: DatosToken, playaId: number, dto: SimularEgresoDto, clientePropio = false) {
    if (!clientePropio) await this.exigirAcceso(identity, playaId);
    const ahora = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_cochera FROM Cochera WHERE id_cochera = ${dto.cocheraId} AND id_playa = ${playaId} FOR UPDATE`;
      const cochera = await tx.cochera.findFirst({
        where: { id: dto.cocheraId, idPlaya: playaId },
        select: { id: true, estado: true, tipoVehiculo: true },
      });
      if (!cochera) throw new NotFoundException('Cochera no encontrada en esta playa');
      const estadia = await tx.estadia.findFirst({
        where: { idCochera: cochera.id, estado: EstadoEstadia.Activa },
        select: {
          id: true, fechaIngreso: true, patente: true, idUsuario: true, requiereRevision: true,
          cochera: { select: { numero: true } },
        },
      });
      if (!estadia) throw new ConflictException('No hay una estadía activa en esta cochera');
      if (estadia.requiereRevision) throw new ConflictException('Primero debe resolverse la revisión pendiente de esta estadía');
      if (dto.confianza < CONFIANZA_MINIMA || dto.patente !== estadia.patente) {
        throw new ConflictException('La lectura de salida no coincide con la estadía activa; requiere revisión del personal');
      }
      const duracionMinutos = Math.max(1, Math.ceil((ahora.getTime() - estadia.fechaIngreso.getTime()) / 60_000));
      const tarifas = await tx.tarifa.findMany({
        where: { idPlaya: playaId, tipoVehiculo: cochera.tipoVehiculo, horaInicio: { not: null }, horaFin: { not: null } },
        select: { horaInicio: true, horaFin: true, precioHora: true, precioFraccion15: true },
      });
      const monto = calcularImporte(tarifas, estadia.fechaIngreso, duracionMinutos);
      const estadiaFinalizada = await tx.estadia.update({
        where: { id: estadia.id },
        data: {
          fechaSalida: ahora,
          montoTotal: monto,
          estado: EstadoEstadia.Finalizada,
          confianzaPatente: new Prisma.Decimal(dto.confianza.toFixed(4)),
          identificadorCamara: dto.identificadorCamara,
        },
        select: {
          id: true, fechaIngreso: true, fechaSalida: true, patente: true, montoTotal: true, estado: true,
          idUsuario: true,
          cochera: { select: { id: true, numero: true, idPlaya: true } },
          pagos: { select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true } },
        },
      });
      await tx.cochera.update({ where: { id: cochera.id }, data: { estado: 'Disponible' } });
      const metodo = estadia.idUsuario ? MetodoPago.MercadoPago : MetodoPago.Efectivo;
      await tx.pago.create({
        data: { fechaPago: ahora, monto, metodo, estado: EstadoPago.Pendiente, idEstadia: estadia.id },
      });
      if (estadia.idUsuario) {
        await tx.notificacion.create({
          data: {
            titulo: 'Estadía finalizada',
            mensaje: `Tu estadía en la cochera ${estadia.cochera.numero} finalizó. Importe: $${monto.toFixed(2)}.`,
            tipo: 'EstadiaFinalizada', fechaEnvio: ahora, idUsuario: estadia.idUsuario,
          },
        });
      }
      const salidaCompleta = await tx.estadia.findUnique({
        where: { id: estadiaFinalizada.id },
        select: {
          id: true, fechaIngreso: true, fechaSalida: true, patente: true, montoTotal: true, estado: true,
          idUsuario: true,
          cochera: { select: { id: true, numero: true, idPlaya: true } },
          pagos: { select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true } },
        },
      });
      return {
        mensaje: 'Salida registrada; se calculó el importe y la cochera volvió a estar disponible',
        requierePago: true,
        estadia: salidaCompleta,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async listarPropias(identity: DatosToken) {
    return this.prisma.estadia.findMany({
      where: { idUsuario: identity.idCuenta },
      select: {
        id: true, fechaIngreso: true, fechaSalida: true, patente: true, idVehiculo: true,
        montoTotal: true, estado: true,
        cochera: { select: { id: true, numero: true, idPlaya: true, playa: { select: { nombre: true, direccion: true } } } },
        pagos: { select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true } },
      },
      orderBy: { fechaIngreso: 'desc' },
    });
  }

  async pagarEstadia(identity: DatosToken, estadiaId: number, dto: PagarEstadiaDto) {
    await this.authorization.assertClienteOwnsStay(identity, estadiaId);
    if (dto.metodo === MetodoPago.Efectivo) {
      throw new ConflictException('El efectivo debe registrarlo el empleado del parking');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_estadia FROM Estadia WHERE id_estadia = ${estadiaId} FOR UPDATE`;
      const estadia = await tx.estadia.findUnique({
        where: { id: estadiaId },
        select: { estado: true, montoTotal: true },
      });
      if (!estadia || estadia.estado !== EstadoEstadia.Finalizada || !estadia.montoTotal) {
        throw new ConflictException('La estadía todavía no está lista para pagar');
      }
      const aprobada = await tx.pago.findFirst({
        where: { idEstadia: estadiaId, estado: EstadoPago.Aprobado }, select: { id: true },
      });
      if (aprobada) throw new ConflictException('La estadía ya está pagada');
      const aprobado = dto.resultado === ResultadoPagoSimulado.Aprobado;
      const pendiente = await tx.pago.findFirst({
        where: { idEstadia: estadiaId, estado: EstadoPago.Pendiente }, orderBy: { id: 'desc' }, select: { id: true },
      });
      const pago = pendiente
        ? await tx.pago.update({
            where: { id: pendiente.id },
            data: { fechaPago: new Date(), metodo: dto.metodo, estado: aprobado ? EstadoPago.Aprobado : EstadoPago.Rechazado },
            select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true },
          })
        : await tx.pago.create({
            data: { fechaPago: new Date(), monto: estadia.montoTotal, metodo: dto.metodo,
              estado: aprobado ? EstadoPago.Aprobado : EstadoPago.Rechazado, idEstadia: estadiaId },
            select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true },
          });
      return { mensaje: aprobado ? 'Pago simulado aprobado' : 'Pago simulado rechazado; puedes reintentar', pago };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async registrarPagoEfectivo(identity: DatosToken, playaId: number, estadiaId: number) {
    await this.exigirAcceso(identity, playaId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_estadia FROM Estadia WHERE id_estadia = ${estadiaId} FOR UPDATE`;
      const estadia = await tx.estadia.findFirst({
        where: { id: estadiaId, estado: EstadoEstadia.Finalizada, cochera: { idPlaya: playaId } },
        select: { id: true, idUsuario: true, montoTotal: true },
      });
      if (!estadia || !estadia.montoTotal) throw new NotFoundException('Estadía finalizada no encontrada');
      if (estadia.idUsuario) throw new ConflictException('El pago digital corresponde al cliente; el efectivo se registra para visitantes sin cuenta');
      const aprobada = await tx.pago.findFirst({ where: { idEstadia: estadiaId, estado: EstadoPago.Aprobado }, select: { id: true } });
      if (aprobada) throw new ConflictException('La estadía ya está pagada');
      const pendiente = await tx.pago.findFirst({ where: { idEstadia: estadiaId, estado: EstadoPago.Pendiente }, orderBy: { id: 'desc' }, select: { id: true } });
      return pendiente
        ? tx.pago.update({ where: { id: pendiente.id }, data: { fechaPago: new Date(), metodo: MetodoPago.Efectivo, estado: EstadoPago.Aprobado }, select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true } })
        : tx.pago.create({ data: { fechaPago: new Date(), monto: estadia.montoTotal, metodo: MetodoPago.Efectivo, estado: EstadoPago.Aprobado, idEstadia: estadiaId }, select: { id: true, monto: true, metodo: true, estado: true, fechaPago: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async confirmarIngreso(identity: DatosToken, playaId: number, estadiaId: number, dto: RevisarPatenteDto) {
    await this.exigirAcceso(identity, playaId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_estadia FROM Estadia WHERE id_estadia = ${estadiaId} FOR UPDATE`;
      const estadia = await tx.estadia.findFirst({
        where: { id: estadiaId, estado: EstadoEstadia.Activa, requiereRevision: true, cochera: { idPlaya: playaId } },
        select: { id: true, patente: true, idCochera: true, fechaIngreso: true, confianzaPatente: true },
      });
      if (!estadia) throw new NotFoundException('Estadía pendiente de revisión no encontrada');
      const patente = dto.patenteConfirmada;
      const otraEstadiaPatente = await tx.estadia.findFirst({
        where: { patente, estado: EstadoEstadia.Activa, id: { not: estadia.id } },
        select: { id: true },
      });
      if (otraEstadiaPatente) throw new ConflictException('La patente ya tiene otra estadía activa');
      const vehiculo = await tx.vehiculo.findUnique({
        where: { patente },
        select: { id: true, idUsuario: true },
      });
      if (vehiculo) {
        const activa = await tx.estadia.findFirst({
          where: { idVehiculo: vehiculo.id, estado: EstadoEstadia.Activa, id: { not: estadia.id } },
          select: { id: true },
        });
        if (activa) throw new ConflictException('El vehículo ya tiene otra estadía activa');
      }
      const actualizada = await tx.estadia.update({
        where: { id: estadia.id },
        data: {
          patente,
          requiereRevision: false,
          idUsuario: vehiculo?.idUsuario ?? null,
          idVehiculo: vehiculo?.id ?? null,
          idEmpleado: identity.tipoCuenta === 'Empleado' ? identity.idCuenta : null,
        },
        select: {
          id: true, fechaIngreso: true, patente: true, confianzaPatente: true,
          requiereRevision: true, identificadorCamara: true,
          cochera: { select: { id: true, numero: true } },
          usuario: { select: { id: true, nombre: true, apellido: true } },
        },
      });
      const tolerancia = await tx.playaEstacionamiento.findUnique({
        where: { id: playaId }, select: { toleranciaLlegadaMinutos: true },
      });
      const margenLlegada = (tolerancia?.toleranciaLlegadaMinutos ?? 15) * 60_000;
      const reservaEnHorario = await tx.reserva.findFirst({
        where: {
          idCochera: estadia.idCochera,
          estado: EstadoReserva.Confirmada,
          ingreso: {
            gte: new Date(estadia.fechaIngreso.getTime() - margenLlegada),
            lte: new Date(estadia.fechaIngreso.getTime() + margenLlegada),
          },
          salidaEstimada: { gt: estadia.fechaIngreso },
        },
        orderBy: { ingreso: 'asc' },
        select: { id: true, idVehiculo: true },
      });
      if (reservaEnHorario && reservaEnHorario.idVehiculo !== vehiculo?.id) {
        throw new ConflictException('Hay una reserva confirmada para otro vehículo; gestiona esa reserva antes de confirmar el ingreso');
      }
      const reserva = vehiculo ? await tx.reserva.findFirst({
        where: {
          idCochera: estadia.idCochera,
          idVehiculo: vehiculo.id,
          estado: EstadoReserva.Confirmada,
          ingreso: {
            gte: new Date(estadia.fechaIngreso.getTime() - margenLlegada),
            lte: new Date(estadia.fechaIngreso.getTime() + margenLlegada),
          },
          salidaEstimada: { gt: estadia.fechaIngreso },
        },
        orderBy: { ingreso: 'asc' },
        select: { id: true },
      }) : null;
      if (reserva) {
        await tx.reserva.update({ where: { id: reserva.id }, data: { estado: EstadoReserva.Utilizada } });
      }
      if (vehiculo?.idUsuario) {
        await tx.notificacion.create({
          data: {
            titulo: 'Estadía iniciada',
            mensaje: `La patente ${patente} inició una estadía en la cochera ${actualizada.cochera.numero}.`,
            tipo: 'EstadiaIniciada', fechaEnvio: new Date(), idUsuario: vehiculo.idUsuario,
          },
        });
      }
      return { mensaje: 'Ingreso confirmado por el personal', reservaUtilizada: Boolean(reserva), estadia: actualizada };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async exigirAcceso(identity: DatosToken, playaId: number) {
    if (identity.tipoCuenta === 'Dueno') {
      await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    } else if (identity.tipoCuenta === 'Empleado') {
      await this.authorization.assertEmpleadoAssignedToPlaya(identity, playaId);
    } else {
      throw new ForbiddenException('Solo el personal del parking puede simular o revisar eventos de cámara');
    }
  }
}
