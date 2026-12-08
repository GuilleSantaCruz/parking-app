import { Body, Controller, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatosToken, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SimulacionEgresoClienteDto, SimulacionIngresoClienteDto } from './dto/simulacion-cliente.dto';
import { CamarasService } from './camaras.service';

@Controller('playas/:playaId/camaras')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('Cliente')
export class CamarasClienteController {
  constructor(private readonly camaras: CamarasService) {}

  @Post('simular-ingreso-cliente')
  simularIngreso(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Body() dto: SimulacionIngresoClienteDto,
    @Req() request: Request & { user: DatosToken },
  ) {
    return this.camaras.simularIngresoCliente(request.user, playaId, dto.vehiculoId, dto.cocheraId);
  }

  @Post('simular-egreso-cliente')
  simularEgreso(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Body() dto: SimulacionEgresoClienteDto,
    @Req() request: Request & { user: DatosToken },
  ) {
    return this.camaras.simularEgresoCliente(request.user, playaId, dto.vehiculoId);
  }
}
