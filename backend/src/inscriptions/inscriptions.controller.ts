import {
  Controller,
  Post,
  Put,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { InscriptionsService } from './inscriptions.service';
import { InscrireEleveDto } from './dto/inscrire-eleve.dto';
import { ClotureAnneeDto } from './dto/cloture-annee.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';

@Controller('api/v1/inscriptions')
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class InscriptionsController {
  constructor(private readonly inscriptionsService: InscriptionsService) {}

  /** POST / — inscrire un élève dans une section */
  @Post()
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  inscrire(@Body() dto: InscrireEleveDto) {
    return this.inscriptionsService.inscrire(dto);
  }

  /** PUT /:eleveId/section — changer de section */
  @Put(':eleveId/section')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  changerSection(
    @Param('eleveId') eleveId: string,
    @Body('sectionId') sectionId: string,
  ) {
    return this.inscriptionsService.changerSection(eleveId, sectionId);
  }

  /** POST /cloture-annee — archivage fin d'année (ADMIN uniquement) */
  @Post('cloture-annee')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  clotureAnnee(@Body() dto: ClotureAnneeDto) {
    return this.inscriptionsService.clotureAnnee(dto);
  }
}
