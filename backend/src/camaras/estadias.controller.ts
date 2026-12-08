import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatosToken, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PagarEstadiaDto } from './dto/procesar-egreso.dto';
import { CamarasService } from './camaras.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class EstadiasController {
  constructor(private readonly camaras: CamarasService) {}

  @Get('estadias/me')
  @Roles('Cliente')
  listarPropias(@Req() req: Request & { user: DatosToken }) {
    return this.camaras.listarPropias(req.user);
  }

  @Post('estadias/:id/pago-simulado')
  @Roles('Cliente')
  pagar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PagarEstadiaDto,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.pagarEstadia(req.user, id, dto);
  }

  @Post('playas/:playaId/estadias/:id/pago-efectivo')
  @Roles('Dueno', 'Empleado')
  pagarEfectivo(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.camaras.registrarPagoEfectivo(req.user, playaId, id);
  }
}
