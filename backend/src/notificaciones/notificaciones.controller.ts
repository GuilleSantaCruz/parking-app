import { Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { DatosToken, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { NotificacionesService } from './notificaciones.service';

@Controller('notificaciones')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('Cliente')
export class NotificacionesController {
  constructor(private readonly notificaciones: NotificacionesService) {}

  @Get('me')
  listar(@Req() req: Request & { user: DatosToken }) {
    return this.notificaciones.listarPropias(req.user);
  }

  @Post('me/leidas')
  marcarTodas(@Req() req: Request & { user: DatosToken }) {
    return this.notificaciones.marcarTodasLeidas(req.user);
  }

  @Patch(':id/leida')
  marcarUna(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user: DatosToken }) {
    return this.notificaciones.marcarLeida(req.user, id);
  }
}
