import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { CantineService } from './cantine.service';
import { CreateCantineMenuDto } from './dto/create-cantine-menu.dto';
import { UpdateCantineMenuDto } from './dto/update-cantine-menu.dto';
import { StatutCantineMenu } from './cantine.schema';

@Controller('api/v1/cantine')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.DIRECTEUR, Role.ADMIN, Role.GESTIONNAIRE_CANTINE)
export class CantineController {
  constructor(private readonly service: CantineService) {}

  @Get()
  list(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut?: string,
    @Query('dateFin') dateFin?: string,
    @Query('statut') statut?: StatutCantineMenu,
    @Query('q') q?: string,
  ) {
    return this.service.list(ecoleId, { dateDebut, dateFin, statut, q });
  }

  @Get('historique')
  historique(
    @CurrentEcole() ecoleId: string,
    @Query('dateDebut') dateDebut?: string,
    @Query('dateFin') dateFin?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.historique(ecoleId, {
      dateDebut,
      dateFin,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  getById(@CurrentEcole() ecoleId: string, @Param('id') id: string) {
    return this.service.getById(ecoleId, id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentEcole() ecoleId: string,
    @Body() dto: CreateCantineMenuDto,
    @Request() req: AuthRequest,
  ) {
    return this.service.create(
      ecoleId,
      {
        userId: req.user.userId,
        email: req.user.email,
        roles: req.user.roles,
      },
      dto,
    );
  }

  @Patch(':id')
  update(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCantineMenuDto,
    @Request() req: AuthRequest,
  ) {
    return this.service.update(
      ecoleId,
      id,
      {
        userId: req.user.userId,
        email: req.user.email,
        roles: req.user.roles,
      },
      dto,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentEcole() ecoleId: string,
    @Param('id') id: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.remove(ecoleId, id, {
      userId: req.user.userId,
      email: req.user.email,
      roles: req.user.roles,
    });
  }
}
