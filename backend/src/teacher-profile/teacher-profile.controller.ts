import {
  Controller,
  Get,
  Put,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { TeacherProfileService } from './teacher-profile.service';
import { UpsertTeacherProfileDto } from './dto/upsert-teacher-profile.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';

interface AuthRequest {
  user: {
    ecoleId?: string;
    ecole_id?: string;
  };
}

@Controller('api/v1/teacher-profiles')
@UseGuards(JwtAuthGuard, MfaGuard, RolesGuard, TenantGuard)
export class TeacherProfileController {
  constructor(private readonly service: TeacherProfileService) {}

  private getEcoleId(req: AuthRequest): string {
    const ecoleId = req.user.ecoleId ?? req.user.ecole_id;
    if (!ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    return ecoleId;
  }

  @Put()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  upsert(@Body() dto: UpsertTeacherProfileDto, @Request() req: AuthRequest) {
    return this.service.upsert(this.getEcoleId(req), dto);
  }

  @Get()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  findAll(@Request() req: AuthRequest) {
    return this.service.findAllByEcole(this.getEcoleId(req));
  }

  @Get(':enseignantId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  findOne(
    @Param('enseignantId', ParseObjectIdPipe) enseignantId: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.findByEnseignant(this.getEcoleId(req), enseignantId);
  }

  @Delete(':enseignantId')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('enseignantId', ParseObjectIdPipe) enseignantId: string,
    @Request() req: AuthRequest,
  ) {
    return this.service.delete(this.getEcoleId(req), enseignantId);
  }
}
