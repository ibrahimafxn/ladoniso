import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FacilityService } from './facility.service';
import { CreateFacilityDto } from './dto/create-facility.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

interface AuthRequest {
  user: {
    ecoleId?: string;
    ecole_id?: string;
  };
}

@Controller([
  'api/v1/facilities',
  'api/v2/infrastructures',
  'api/v2/facilities',
])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class FacilityController {
  constructor(private readonly service: FacilityService) {}

  private getEcoleId(req: AuthRequest): string {
    return req.user.ecoleId ?? req.user.ecole_id ?? '';
  }

  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateFacilityDto, @Request() req: AuthRequest) {
    return this.service.create(this.getEcoleId(req), dto);
  }

  @Get()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  findAll(@Request() req: AuthRequest) {
    return this.service.findAll(this.getEcoleId(req));
  }

  @Get('summary')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
    Role.SUPERVISEUR_DRENA,
    Role.DREN,
  )
  getNationalSummary() {
    return this.service.getNationalSummary();
  }

  @Get('summary/drena/:region')
  @Roles(
    Role.SUPER_ADMIN,
    Role.SUPERVISEUR_MENA,
    Role.MINISTRE,
    Role.DGPE,
    Role.DPS,
    Role.DISI,
    Role.SUPERVISEUR_DRENA,
    Role.DREN,
  )
  getDrenSummary(@Param('region') region: string) {
    return this.service.getNationalSummary(region);
  }

  @Patch(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  update(
    @Param('id') id: string,
    @Body() dto: Partial<CreateFacilityDto>,
    @Request() req: AuthRequest,
  ) {
    return this.service.update(this.getEcoleId(req), id, dto);
  }

  @Delete(':id')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @Request() req: AuthRequest) {
    return this.service.remove(this.getEcoleId(req), id);
  }
}
