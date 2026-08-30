import { Body, Controller, Get, Patch, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { ParentProfileService } from './parent-profile.service';
import { UpdateParentProfileDto } from './dto/parent-profile.dto';

@Controller('api/v1/parent-profile')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
@Roles(Role.PARENT)
export class ParentProfileController {
  constructor(private readonly profiles: ParentProfileService) {}

  @Get('me')
  getMe(@Request() req: AuthRequest) {
    return this.profiles.get(req.user.userId);
  }

  @Patch('me')
  updateMe(
    @Request() req: AuthRequest,
    @Body() dto: UpdateParentProfileDto,
  ) {
    return this.profiles.update(req.user.userId, dto);
  }
}
