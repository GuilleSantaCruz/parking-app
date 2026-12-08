import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../auth/authorization.service';
import { DatosToken } from '../auth/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

const INTERVALO_MS = 60_000;
const HORAS_RECORDATORIO = 48;

@Injectable()
export class NotificacionesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificacionesService.name);
  private temporizador?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  onModuleInit() {
    void this.ejecutarTareasProgramadas();
    this.temporizador = setInterval(() => void this.ejecutarTareasProgramadas(), INTERVALO_MS);
    this.temporizador.unref?.();
  }

  onModuleDestroy() {
    if (this.temporizador) clearInterval(this.temporizador);
  }

  async listarPropias(identity: DatosToken) {
    return this.prisma.notificacion.findMany({
      where: { idUsuario: identity.idCuenta },
      select: {
        id: true, titulo: true, mensaje: true, tipo: true,
        fechaEnvio: true, leida: true,
        reserva: { select: { id: true, ingreso: true, estado: true } },
      },
      orderBy: { fechaEnvio: 'desc' },
      take: 50,
    });
  }

  async marcarLeida(identity: DatosToken, id: number) {
    await this.authorization.assertClienteOwnsNotification(identity, id);
    return this.prisma.notificacion.update({
      where: { id },
      data: { leida: true },
      select: { id: true, titulo: true, tipo: true, leida: true, fechaEnvio: true },
    });
  }

  async marcarTodasLeidas(identity: DatosToken) {
    const resultado = await this.prisma.notificacion.updateMany({
      where: { idUsuario: identity.idCuenta, leida: false },
      data: { leida: true },
    });
    return { actualizadas: resultado.count };
  }

  async generarRecordatoriosProximos(): Promise<number> {
    const ahora = new Date();
    const hasta = new Date(ahora.getTime() + HORAS_RECORDATORIO * 60 * 60_000);
    const reservas = await this.prisma.reserva.findMany({
      where: {
        estado: 'Confirmada',
        ingreso: { gt: ahora, lte: hasta },
      },
      select: {
        id: true, idUsuario: true, ingreso: true,
        cochera: { select: { numero: true, playa: { select: { nombre: true } } } },
      },
    });

    let creadas = 0;
    for (const reserva of reservas) {
      try {
        await this.prisma.notificacion.create({
          data: {
            titulo: 'Recordatorio de reserva',
            mensaje: `Recordá tu reserva en ${reserva.cochera.playa.nombre}, cochera ${reserva.cochera.numero}, el ${this.formatearFecha(reserva.ingreso)}.`,
            tipo: 'RecordatorioReserva',
            fechaEnvio: ahora,
            idUsuario: reserva.idUsuario,
            idReserva: reserva.id,
          },
        });
        creadas++;
      } catch (error) {
        if (!this.esDuplicado(error)) throw error;
      }
    }
    return creadas;
  }

  private async ejecutarTareasProgramadas(): Promise<void> {
    try {
      await this.vencerSeniasPendientes();
      await this.generarRecordatoriosProximos();
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : 'Error desconocido';
      this.logger.error(`No se pudieron procesar las notificaciones programadas: ${mensaje}`);
    }
  }

  private async vencerSeniasPendientes(): Promise<void> {
    const ahora = new Date();
    const vencidas = await this.prisma.reserva.findMany({
      where: { estado: 'Pendiente', vencePagoSena: { lte: ahora } },
      select: { id: true },
    });
    for (const { id } of vencidas) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id_reserva FROM Reserva WHERE id_reserva = ${id} FOR UPDATE`;
        const reserva = await tx.reserva.findUnique({
          where: { id },
          select: {
            estado: true, vencePagoSena: true, idUsuario: true,
            cochera: { select: { numero: true } },
          },
        });
        if (
          !reserva || reserva.estado !== 'Pendiente' ||
          !reserva.vencePagoSena || reserva.vencePagoSena > ahora
        ) return;
        await tx.reserva.update({ where: { id }, data: { estado: 'Vencida' } });
        await tx.notificacion.create({
          data: {
            titulo: 'Reserva vencida',
            mensaje: `La reserva de la cochera ${reserva.cochera.numero} venció porque no se pagó la seña dentro del plazo.`,
            tipo: 'ReservaVencida', fechaEnvio: ahora,
            idUsuario: reserva.idUsuario, idReserva: id,
          },
        });
      });
    }
  }

  private formatearFecha(fecha: Date): string {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(fecha);
  }

  private esDuplicado(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }
}
