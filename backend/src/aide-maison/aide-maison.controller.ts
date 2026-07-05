import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import {
  StatutGuidePedagogique,
  StatutRecommandationParentale,
} from './aide-maison.schema';
import { AideMaisonService } from './aide-maison.service';
import { AssistantIaDto } from './dto/assistant-ia.dto';
import { CreateGuideDto } from './dto/create-guide.dto';
import { FeedbackAideMaisonDto } from './dto/feedback-aide-maison.dto';
import { RefuseRecommandationDto } from './dto/refuse-recommandation.dto';

@Controller(['api/v1/aide-maison', 'api/v2/aide-maison'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class AideMaisonController {
  constructor(private readonly aideMaison: AideMaisonService) {}

  @Get('guides')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  listGuides(
    @CurrentEcole() ecoleId: string,
    @Query('statut') statut?: StatutGuidePedagogique,
  ) {
    return this.aideMaison.listGuides(ecoleId, statut);
  }

  @Post('guides')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  createGuide(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Body() dto: CreateGuideDto,
  ) {
    return this.aideMaison.createGuide(ecoleId, req.user.userId, dto);
  }

  @Post('guides/:id/validate')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  validateGuide(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.validateGuide(id, ecoleId, req.user.userId);
  }

  @Post('diagnostics/:eleveId/run')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  @HttpCode(HttpStatus.OK)
  runDiagnostic(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.runDiagnosticsForEleve(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Get('profil-ia/:eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  profilEleveIa(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.buildProfilEleveIa(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
    });
  }

  @Post('assistant-ia/:eleveId')
  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  @HttpCode(HttpStatus.OK)
  assistantIa(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Body() dto: AssistantIaDto,
  ) {
    return this.aideMaison.genererConseilIaParent(eleveId, ecoleId, {
      userId: req.user.userId,
      roles: req.user.roles,
      objectif: dto.objectif,
      question: dto.question,
    });
  }

  @Get('recommandations')
  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.ATSEM)
  listRecommendations(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Query('eleveId') eleveId?: string,
    @Query('statut') statut?: StatutRecommandationParentale,
  ) {
    return this.aideMaison.listRecommendations(
      ecoleId,
      { userId: req.user.userId, roles: req.user.roles },
      eleveId,
      statut,
    );
  }

  @Post('recommandations/:id/validate')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  validateRecommendation(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.validateRecommendation(id, ecoleId, req.user.userId);
  }

  @Post('recommandations/:id/publish')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  publishRecommendation(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.publishRecommendation(id, ecoleId, req.user.userId);
  }

  @Post('recommandations/:id/refuse')
  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  refuseRecommendation(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentEcole() ecoleId: string,
    @Body() dto: RefuseRecommandationDto,
  ) {
    return this.aideMaison.refuseRecommendation(id, ecoleId, dto.motif);
  }

  @Get('parent/:eleveId')
  @Roles(Role.PARENT)
  listForParent(
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
  ) {
    return this.aideMaison.listForParent(eleveId, ecoleId, req.user.userId);
  }

  @Post('feedback/:recommandationId')
  @Roles(Role.PARENT)
  @HttpCode(HttpStatus.OK)
  recordFeedback(
    @Param('recommandationId', ParseObjectIdPipe) recommandationId: string,
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Body() dto: FeedbackAideMaisonDto,
  ) {
    return this.aideMaison.recordFeedback(
      recommandationId,
      ecoleId,
      req.user.userId,
      dto,
    );
  }

  @Get('impact')
  @Roles(
    Role.DIRECTEUR,
    Role.ADMIN,
    Role.DREN,
    Role.DGPE,
    Role.DPS,
    Role.MINISTRE,
  )
  impact(@CurrentEcole() ecoleId: string) {
    return this.aideMaison.impact(ecoleId);
  }
}
