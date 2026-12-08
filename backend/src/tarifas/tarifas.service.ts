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
import { ActualizarTarifaDto } from './dto/actualizar-tarifa.dto';
import { CrearTarifaDto } from './dto/crear-tarifa.dto';

@Injectable()
export class TarifasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async listarPublicas(playaId: number) {
    const existe = await this.prisma.playaEstacionamiento.findUnique({
      where: { id: playaId },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Playa no encontrada');
    const tarifas = await this.prisma.tarifa.findMany({
      where: { idPlaya: playaId },
      select: this.camposTarifa(),
      orderBy: { id: 'asc' },
    });
    return tarifas.map((tarifa) => this.formatoTarifa(tarifa));
  }

  async crear(identity: DatosToken, playaId: number, dto: CrearTarifaDto) {
    await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    const precioHora = this.precio(dto.precioHora);
    const precioFraccion15 = this.precioFraccion(dto.precioFraccion15, precioHora);
    this.validarHorario(dto.horaInicio, dto.horaFin);
    await this.validarSolapamiento(playaId, dto.tipoVehiculo, dto.horaInicio, dto.horaFin);
    const tarifa = await this.prisma.tarifa.create({
      data: {
        descripcion: dto.descripcion, precioHora, precioFraccion15,
        tipoVehiculo: dto.tipoVehiculo,
        horaInicio: this.hora(dto.horaInicio), horaFin: this.hora(dto.horaFin), idPlaya: playaId,
      },
      select: this.camposTarifa(),
    });
    return this.formatoTarifa(tarifa);
  }

  async actualizar(
    identity: DatosToken,
    playaId: number,
    tarifaId: number,
    dto: ActualizarTarifaDto,
  ) {
    await this.authorization.assertDuenoOwnsPlaya(identity, playaId);
    const tarifa = await this.prisma.tarifa.findFirst({
      where: { id: tarifaId, idPlaya: playaId },
      select: {
        id: true, tipoVehiculo: true, horaInicio: true, horaFin: true,
        precioHora: true, precioFraccion15: true,
      },
    });
    if (!tarifa) throw new NotFoundException('Tarifa no encontrada en esta playa');

    const precioHora = dto.precioHora !== undefined ? this.precio(dto.precioHora) : tarifa.precioHora;
    const horaInicio = dto.horaInicio ?? this.formatoHora(tarifa.horaInicio);
    const horaFin = dto.horaFin ?? this.formatoHora(tarifa.horaFin);
    const tipoVehiculo = dto.tipoVehiculo ?? tarifa.tipoVehiculo;
    const cambioHorario = dto.horaInicio !== undefined || dto.horaFin !== undefined || dto.tipoVehiculo !== undefined;
    if (cambioHorario) {
      if (!tipoVehiculo || !horaInicio || !horaFin) {
        throw new UnprocessableEntityException('La tarifa debe tener vehículo y horario completos');
      }
      this.validarHorario(horaInicio, horaFin);
      await this.validarSolapamiento(playaId, tipoVehiculo, horaInicio, horaFin, tarifaId);
    }
    if (dto.precioHora !== undefined || dto.precioFraccion15 !== undefined) {
      const fraccion = dto.precioFraccion15 !== undefined
        ? this.precioFraccion(dto.precioFraccion15, precioHora)
        : tarifa.precioFraccion15;
      if (fraccion && fraccion.greaterThan(precioHora.div(4))) {
        throw new UnprocessableEntityException('La fracción de 15 minutos no puede superar un cuarto de la tarifa horaria');
      }
      const estadiaActiva = await this.prisma.estadia.findFirst({
        where: {
          estado: 'Activa',
          cochera: { is: { idPlaya: playaId, idTarifa: tarifaId } },
        },
        select: { id: true },
      });
      if (estadiaActiva) {
        throw new ConflictException('No se puede cambiar una tarifa asociada a una estadía activa');
      }
    }

    const actualizado = await this.prisma.tarifa.update({
      where: { id: tarifaId },
      data: {
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
        ...(dto.precioHora !== undefined ? { precioHora: this.precio(dto.precioHora) } : {}),
        ...(dto.precioFraccion15 !== undefined ? { precioFraccion15: this.precioFraccion(dto.precioFraccion15, precioHora) } : {}),
        ...(dto.tipoVehiculo !== undefined ? { tipoVehiculo: dto.tipoVehiculo } : {}),
        ...(dto.horaInicio !== undefined ? { horaInicio: this.hora(dto.horaInicio) } : {}),
        ...(dto.horaFin !== undefined ? { horaFin: this.hora(dto.horaFin) } : {}),
      },
      select: this.camposTarifa(),
    });
    return this.formatoTarifa(actualizado);
  }

  private precio(valor: string): Prisma.Decimal {
    const precio = new Prisma.Decimal(valor);
    if (!precio.isFinite() || precio.lessThanOrEqualTo(0)) {
      throw new UnprocessableEntityException('El precio por hora debe ser mayor a cero');
    }
    return precio;
  }

  private precioFraccion(valor: string, precioHora: Prisma.Decimal): Prisma.Decimal {
    const precio = new Prisma.Decimal(valor);
    if (!precio.isFinite() || precio.isNegative() || precio.greaterThan(precioHora.div(4))) {
      throw new UnprocessableEntityException('La fracción debe estar entre cero y un cuarto de la tarifa horaria');
    }
    return precio;
  }

  private hora(valor: string): Date { return new Date(`1970-01-01T${valor}:00.000Z`); }
  private formatoHora(valor: Date | null): string | null {
    return valor ? `${String(valor.getUTCHours()).padStart(2, '0')}:${String(valor.getUTCMinutes()).padStart(2, '0')}` : null;
  }
  private validarHorario(inicio: string, fin: string): void {
    if (inicio === fin && inicio !== '00:00') {
      throw new UnprocessableEntityException('La franja solo puede tener el mismo inicio y fin para representar todo el día (00:00–00:00)');
    }
  }

  private async validarSolapamiento(
    playaId: number, tipoVehiculo: import('@prisma/client').TipoVehiculo,
    inicio: string, fin: string, excluirId?: number,
  ): Promise<void> {
    const existing = await this.prisma.tarifa.findMany({
      where: { idPlaya: playaId, tipoVehiculo, ...(excluirId ? { id: { not: excluirId } } : {}), horaInicio: { not: null }, horaFin: { not: null } },
      select: { horaInicio: true, horaFin: true },
    });
    const segmentos = (a: string, b: string): Array<[number, number]> => {
      const min = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
      const x = min(a), y = min(b);
      if (x === y) return [[0, 1440]];
      return x < y ? [[x, y]] : [[x, 1440], [0, y]];
    };
    const nuevo = segmentos(inicio, fin);
    for (const row of existing) {
      const anterior = segmentos(this.formatoHora(row.horaInicio)!, this.formatoHora(row.horaFin)!);
      if (nuevo.some(([a, b]) => anterior.some(([c, d]) => a < d && c < b))) {
        throw new ConflictException('Ya existe una tarifa para ese vehículo en un horario superpuesto');
      }
    }
  }

  private camposTarifa() {
    return { id: true, descripcion: true, precioHora: true, precioFraccion15: true,
      tipoVehiculo: true, horaInicio: true, horaFin: true, idPlaya: true } as const;
  }

  private formatoTarifa<T extends { horaInicio: Date | null; horaFin: Date | null }>(tarifa: T) {
    return {
      ...tarifa,
      horaInicio: this.formatoHora(tarifa.horaInicio),
      horaFin: this.formatoHora(tarifa.horaFin),
    };
  }
}
