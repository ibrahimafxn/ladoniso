import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ParentService } from './parent.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

@Controller('api/v1/parent')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class ParentController {
  constructor(private readonly parentService: ParentService) {}

  @Get('bilan-semaine/:eleveId')
  @Roles(Role.PARENT)
  getBilanSemaine(
    @Param('eleveId') eleveId: string,
    @Query('dateDebut') dateDebut: string | undefined,
    @Query('dateFin') dateFin: string | undefined,
    @Request() req: AuthRequest,
    @CurrentEcole() ecoleId: string,
  ) {
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;
    if (
      !dateDebut ||
      !dateFin ||
      !isoRe.test(dateDebut) ||
      !isoRe.test(dateFin)
    ) {
      throw new BadRequestException(
        'dateDebut et dateFin (YYYY-MM-DD) sont requis',
      );
    }
    return this.parentService.getBilanSemaine(
      eleveId,
      req.user.userId,
      ecoleId,
      dateDebut,
      dateFin,
    );
  }

  @Get('summary/:eleveId')
  @Roles(Role.PARENT)
  getSummary(
    @Param('eleveId') eleveId: string,
    @Query('annee') annee: string | undefined,
    @Query('mois') mois: string | undefined,
    @Request() req: AuthRequest,
    @CurrentEcole() ecoleId: string,
  ) {
    const a = annee ? parseInt(annee, 10) : new Date().getFullYear();
    const m = mois ? parseInt(mois, 10) : new Date().getMonth() + 1;
    if (!Number.isInteger(a) || !Number.isInteger(m) || m < 1 || m > 12) {
      throw new BadRequestException('Période invalide');
    }
    return this.parentService.getChildSummary(
      eleveId,
      req.user.userId,
      ecoleId,
      a,
      m,
    );
  }
}
