import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatosToken, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CrearReservaDto } from './dto/crear-reserva.dto';
import { PagarSenaDto } from './dto/pagar-sena.dto';
import { ReservasService } from './reservas.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReservasController {
  constructor(private readonly reservas: ReservasService) {}

  @Post('reservas')
  @Roles('Cliente')
  crear(@Body() dto: CrearReservaDto, @Req() req: Request & { user: DatosToken }) {
    return this.reservas.crear(req.user, dto);
  }

  @Post('reservas/presupuesto')
  @Roles('Cliente')
  cotizar(@Body() dto: CrearReservaDto, @Req() req: Request & { user: DatosToken }) {
    return this.reservas.cotizar(req.user, dto);
  }

  @Get('reservas/me')
  @Roles('Cliente')
  listarPropias(@Req() req: Request & { user: DatosToken }) {
    return this.reservas.listarPropias(req.user);
  }

  @Get('reservas/:id')
  @Roles('Cliente')
  detallePropio(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: DatosToken }) {
    return this.reservas.detallePropia(req.user, id);
  }

  @Post('reservas/:id/pago-sena')
  @Roles('Cliente')
  pagarSena(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PagarSenaDto,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.reservas.pagarSena(req.user, id, dto);
  }

  @Post('reservas/:id/cancelar')
  @Roles('Cliente')
  cancelarPropia(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: DatosToken }) {
    return this.reservas.cancelarPropia(req.user, id);
  }

  @Get('playas/:playaId/reservas')
  @Roles('Dueno', 'Empleado')
  listarPlaya(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.reservas.listarPlaya(req.user, playaId);
  }

  @Post('playas/:playaId/reservas/:id/cancelar')
  @Roles('Dueno', 'Empleado')
  cancelarPorPlaya(
    @Param('playaId', ParseIntPipe) playaId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: Request & { user: DatosToken },
  ) {
    return this.reservas.cancelarPorPlaya(req.user, playaId, id);
  }
}
