import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatosToken, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { RevisarPatenteDto, SimularIngresoDto } from './dto/simular-ingreso.dto';
import { SimularEgresoDto } from './dto/procesar-egreso.dto';
import { CamarasService } from './camaras.service';

@Controller('playas/:playaId/camaras')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('Dueno', 'Empleado')
export class CamarasController {
  constructor(private readonly camaras: CamarasService) {}

  @Post('simular-ingreso')
  simularIngreso(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Body() dto: SimularIngresoDto,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.simularIngreso(req.user, playaId, dto);
  }

  @Post('simular-egreso')
  simularEgreso(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Body() dto: SimularEgresoDto,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.simularEgreso(req.user, playaId, dto);
  }

  @Get('ingresos-pendientes-confirmacion')
  pendientesConfirmacion(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.listarPendientesConfirmacion(req.user, playaId);
  }

  @Patch('estadias/:estadiaId/confirmar-ingreso')
  confirmarIngreso(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Param('estadiaId', ParseIntPipe) estadiaId: number,
    @Body() dto: RevisarPatenteDto,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.confirmarIngreso(req.user, playaId, estadiaId, dto);
  }
}
