import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { SauverGroupesDto } from './groupes.schema';
import { GroupesService } from './groupes.service';

@Controller(['api/v1/groupes', 'api/v2/groupes'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.ADMIN, Role.DIRECTEUR, Role.ENSEIGNANT)
export class GroupesController {
  constructor(private service: GroupesService) {}
  @Get()
  classes(@CurrentEcole() id: string, @Request() req: AuthRequest) {
    return this.service.classes(id, req.user);
  }
  @Get(':section')
  lire(
    @CurrentEcole() id: string,
    @Request() req: AuthRequest,
    @Param('section', ParseObjectIdPipe) section: string,
  ) {
    return this.service.lire(id, req.user, section);
  }
  @Put(':section')
  sauver(
    @CurrentEcole() id: string,
    @Request() req: AuthRequest,
    @Param('section', ParseObjectIdPipe) section: string,
    @Body() dto: SauverGroupesDto,
  ) {
    return this.service.sauver(id, req.user, section, dto);
  }
}
