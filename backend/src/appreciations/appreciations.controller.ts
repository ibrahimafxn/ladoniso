import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AppreciationsService } from './appreciations.service';
import { UpsertAppreciationDto } from './dto/upsert-appreciation.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/appreciations')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AppreciationsController {
  constructor(private readonly svc: AppreciationsService) {}

  @Get(':eleveId')
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  findByEleve(
    @Param('eleveId') eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('periode') periode?: string,
  ) {
    return this.svc.findByEleve(eleveId, ecoleId, req.user, periode);
  }

  @Post()
  @Roles(Role.ENSEIGNANT, Role.ATSEM, Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  upsert(
    @Body() dto: UpsertAppreciationDto,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.upsert(
      dto.eleveId,
      ecoleId,
      dto.periode,
      dto.texte,
      req.user,
    );
  }

  @Delete(':id')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  remove(
    @Param('id') id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.svc.remove(id, ecoleId, req.user);
  }
}
