import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CamarasController } from './camaras.controller';
import { CamarasClienteController } from './camaras-cliente.controller';
import { CamarasService } from './camaras.service';
import { EstadiasController } from './estadias.controller';

@Module({
  imports: [AuthModule],
  controllers: [CamarasController, CamarasClienteController, EstadiasController],
  providers: [CamarasService],
})
export class CamarasModule {}
