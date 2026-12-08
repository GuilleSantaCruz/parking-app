import { UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type TarifaParaCalculo = {
  horaInicio: Date | null;
  horaFin: Date | null;
  precioHora: Prisma.Decimal;
  precioFraccion15: Prisma.Decimal | null;
};

const MINUTO_MS = 60_000;
const ZONA_HORARIA = 'America/Argentina/Buenos_Aires';

export function calcularImporte(
  tarifas: TarifaParaCalculo[],
  inicio: Date,
  duracionMinutos: number,
): Prisma.Decimal {
  const tarifaEn = (fecha: Date) => {
    const minuto = minutoDelDia(fecha);
    const coincidentes = tarifas.filter((tarifa) => {
      if (!tarifa.horaInicio || !tarifa.horaFin) return false;
      const desde = tarifa.horaInicio.getUTCHours() * 60 + tarifa.horaInicio.getUTCMinutes();
      const hasta = tarifa.horaFin.getUTCHours() * 60 + tarifa.horaFin.getUTCMinutes();
      if (desde === hasta) return true;
      return desde < hasta ? minuto >= desde && minuto < hasta : minuto >= desde || minuto < hasta;
    });
    if (coincidentes.length !== 1) {
      throw new UnprocessableEntityException('No hay una tarifa única configurada para todo el período');
    }
    return coincidentes[0];
  };

  let total = new Prisma.Decimal(0);
  if (duracionMinutos <= 30) {
    total = tarifaEn(inicio).precioHora.div(2);
  } else {
    total = tarifaEn(inicio).precioHora;
    const fracciones = Math.ceil((duracionMinutos - 60) / 15);
    for (let i = 0; i < fracciones; i++) {
      const comienzoTramo = new Date(inicio.getTime() + (60 + i * 15) * MINUTO_MS);
      const tarifa = tarifaEn(comienzoTramo);
      if (!tarifa.precioFraccion15) {
        throw new UnprocessableEntityException('La tarifa no define el importe por fracción de 15 minutos');
      }
      total = total.add(tarifa.precioFraccion15);
    }
  }
  return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

function minutoDelDia(fecha: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA_HORARIA,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha);
  return Number(parts.find((part) => part.type === 'hour')?.value) * 60 +
    Number(parts.find((part) => part.type === 'minute')?.value);
}
