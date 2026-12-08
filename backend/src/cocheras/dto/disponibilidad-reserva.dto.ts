import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { TipoVehiculoDto } from '../../vehiculos/dto/crear-vehiculo.dto';

export class DisponibilidadReservaDto {
  @IsDateString({ strict: true })
  ingreso: string;

  @IsDateString({ strict: true })
  salidaEstimada: string;

  @IsOptional()
  @IsEnum(TipoVehiculoDto)
  tipoVehiculo?: TipoVehiculoDto;
}
