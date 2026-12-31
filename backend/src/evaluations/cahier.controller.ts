import { parentLinkFilter } from '../eleves/student-scope';
import { schoolUpdates } from '../common/school-updates';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Request,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import {
  IsBoolean,
  IsDateString,
  IsMongoId,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { TenantGuard } from '../auth/guards/tenant.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentEcole } from '../auth/decorators/current-ecole.decorator';
import type {
  AuthRequest,
  RequestUser,
} from '../auth/interfaces/auth-request.interface';
import { Role } from '../common/enums/roles.enum';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { SectionAccessService } from '../sections/section-access.service';
import {
  Section,
  SectionDocument,
  CycleScolaire,
  NIVEAU_TO_CYCLE,
} from '../sections/section.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { UploadService } from '../upload/upload.service';
import { PeriodeClotureService } from './periode-cloture.service';
import { Trimestre } from './evaluation.schema';
import type { Lecon, Copie } from './cahier.schema';

class CoursDto {
  @IsMongoId() sectionId: string;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @IsString() @Matches(/\S/) @MaxLength(100) matiere: string;
  @IsString() @Matches(/\S/) @MaxLength(160) titre: string;
  @IsString() @MaxLength(500) objectif: string;
  @IsString() @Matches(/\S/) @MaxLength(12000) contenu: string;
  @IsString() @MaxLength(4000) devoir: string;
  @IsString() @Matches(/^(?:\d{4}-\d{2}-\d{2})?$/) echeance: string;
}
class TexteDto {
  @IsString() @Matches(/\S/) @MaxLength(8000) texte: string;
}
class FormatDto {
  @IsBoolean() notes: boolean;
}

@Controller(['api/v1/cahier', 'api/v2/cahier'])
@UseGuards(JwtAuthGuard, RolesGuard, TenantGuard)
export class CahierController {
  constructor(
    @InjectModel('LeconCahier') private cours: Model<Lecon>,
    @InjectModel('CopieCahier') private copies: Model<Copie>,
    @InjectModel(Section.name) private sections: Model<SectionDocument>,
    @InjectModel(Eleve.name) private eleves: Model<EleveDocument>,
    private acces: SectionAccessService,
    private stockage: UploadService,
    private clotures: PeriodeClotureService,
  ) {}

  private async section(
    ecoleId: string,
    user: RequestUser,
    sectionId: string,
    eleveId?: string,
  ) {
    if (user.roles.includes(Role.PARENT)) {
      if (
        !eleveId ||
        !Types.ObjectId.isValid(eleveId) ||
        !(await this.eleves.exists({
          _id: eleveId,
          ecoleId,
          actif: true,
          sectionId,
          ...parentLinkFilter(new Types.ObjectId(user.userId)),
        }))
      )
        throw new ForbiddenException();
    } else
      await this.acces.assertSectionAllowed(
        user.userId,
        user.roles,
        ecoleId,
        sectionId,
      );
    const classe = await this.sections
      .findOne({ _id: sectionId, ecoleId, active: true })
      .select('niveau anneeScol bulletinNotesPrimaire')
      .lean()
      .exec();
    if (!classe) throw new NotFoundException('Classe indisponible');
    return classe;
  }

  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN, Role.PARENT)
  @Get('classe/:id')
  async liste(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query('eleveId') eleveId?: string,
    @Query('avant') avant?: string,
  ) {
    const classe = await this.section(ecoleId, req.user, id, eleveId);
    const parent = req.user.roles.includes(Role.PARENT);
    if (avant && !Types.ObjectId.isValid(avant))
      throw new BadRequestException();
    const cours = await this.cours
      .find({
        ecoleId,
        sectionId: id,
        ...(avant ? { _id: { $lt: new Types.ObjectId(avant) } } : {}),
      })
      .sort({ _id: -1 })
      .limit(21)
      .lean()
      .exec();
    const page = cours.slice(0, 20);
    const copies = await this.copies
      .find({
        ecoleId,
        leconId: { $in: page.map((c) => c._id) },
        ...(parent ? { eleveId } : {}),
      })
      .select('leconId eleveId reponse remise correction')
      .lean()
      .exec();
    return {
      primaire: NIVEAU_TO_CYCLE[classe.niveau] === CycleScolaire.PRIMAIRE,
      notes: !!classe.bulletinNotesPrimaire,
      suivant: cours.length > 20 ? String(page[19]._id) : null,
      cours: page.map((c) => ({
        id: String(c._id),
        titre: c.titre,
        contenu: c.contenu,
        objectif: c.objectif,
        matiere: c.matiere,
        date: c.date,
        devoir: c.devoir,
        echeance: c.echeance,
        support: !!c.support,
        copies: copies.filter((x) => String(x.leconId) === String(c._id)),
      })),
    };
  }

  @Roles(Role.DIRECTEUR, Role.ADMIN)
  @Put('classe/:id/format')
  async format(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: FormatDto,
  ) {
    const classe = await this.section(ecoleId, req.user, id);
    if (NIVEAU_TO_CYCLE[classe.niveau] !== CycleScolaire.PRIMAIRE)
      throw new BadRequestException('Réservé au primaire');
    for (const t of Object.values(Trimestre)) {
      await this.clotures.assertPeriodeOuverte(ecoleId, classe.anneeScol, t);
    }
    const result = await this.sections.updateOne(
      { _id: id, ecoleId, active: true, anneeScol: classe.anneeScol },
      { $set: { bulletinNotesPrimaire: dto.notes } },
    );
    if (!result.matchedCount) throw new ConflictException();
    return { notes: dto.notes };
  }

  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @UseInterceptors(
    FileInterceptor('support', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  @Post('cours')
  async publier(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Body() dto: CoursDto,
    @UploadedFile() fichier?: Express.Multer.File,
  ) {
    await this.section(ecoleId, req.user, dto.sectionId);
    const devoir = dto.devoir.trim();
    if (
      !!devoir !== !!dto.echeance ||
      (dto.echeance &&
        (dto.echeance < dto.date ||
          !Number.isFinite(Date.parse(dto.echeance)) ||
          new Date(dto.echeance).toISOString().slice(0, 10) !== dto.echeance))
    )
      throw new BadRequestException(
        'Vérifiez la consigne et la date de remise.',
      );
    let support = '';
    if (fichier) {
      if (
        fichier.mimetype !== 'application/pdf' ||
        fichier.buffer.subarray(0, 5).toString() !== '%PDF-'
      )
        throw new BadRequestException('PDF attendu');
      support = await this.stockage.uploadFile(
        'cahier/' + ecoleId + '/' + randomUUID() + '.pdf',
        fichier.buffer,
        'application/pdf',
      );
    }
    try {
      const c = await this.cours.create({
        ecoleId,
        sectionId: dto.sectionId,
        auteur: req.user.userId,
        date: dto.date,
        matiere: dto.matiere.trim(),
        titre: dto.titre.trim(),
        objectif: dto.objectif.trim(),
        contenu: dto.contenu.trim(),
        devoir,
        echeance: dto.echeance,
        support,
      });
      schoolUpdates.next({ ecoleId, sectionId: dto.sectionId });
      return { id: String(c._id) };
    } catch (err) {
      if (support)
        await this.stockage.deletePhoto(support).catch(() => undefined);
      throw err;
    }
  }

  private async lecon(
    ecoleId: string,
    user: RequestUser,
    id: string,
    eleveId?: string,
  ) {
    const cours = await this.cours.findOne({ _id: id, ecoleId }).lean().exec();
    if (!cours) throw new NotFoundException();
    await this.section(ecoleId, user, String(cours.sectionId), eleveId);
    return cours;
  }

  @Roles(Role.PARENT, Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @Get('cours/:id/support')
  async support(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query('eleveId') eleveId?: string,
  ) {
    const cours = await this.lecon(ecoleId, req.user, id, eleveId);
    if (!cours.support) throw new NotFoundException();
    return new StreamableFile(
      await this.stockage.getObjectStream(cours.support),
      {
        type: 'application/pdf',
        disposition: 'attachment; filename="cours.pdf"',
      },
    );
  }

  @Roles(Role.PARENT)
  @Put('cours/:id/remise/:eleveId')
  async remettre(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('eleveId', ParseObjectIdPipe) eleveId: string,
    @Body() dto: TexteDto,
  ) {
    const cours = await this.lecon(ecoleId, req.user, id, eleveId);
    if (!cours.devoir) throw new BadRequestException('Aucun devoir');
    if (new Date().toISOString().slice(0, 10) > cours.echeance)
      throw new ConflictException('Date de remise dépassée');
    try {
      await this.copies.updateOne(
        { ecoleId, leconId: id, eleveId, correction: '' },
        { $set: { remise: new Date(), reponse: dto.texte.trim() } },
        { upsert: true },
      );
    } catch (err) {
      if ((err as { code?: number }).code === 11000)
        throw new ConflictException(
          'Copie déjà corrigée ou modifiée. Actualisez le cahier.',
        );
      throw err;
    }
    return { ok: true };
  }

  @Roles(Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN)
  @Put('cours/:id/correction/:copieId')
  async corriger(
    @CurrentEcole() ecoleId: string,
    @Request() req: AuthRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('copieId', ParseObjectIdPipe) copieId: string,
    @Body() dto: TexteDto,
  ) {
    await this.lecon(ecoleId, req.user, id);
    const result = await this.copies
      .findOneAndUpdate(
        { _id: copieId, ecoleId, leconId: id },
        { $set: { correction: dto.texte.trim(), corrigePar: req.user.userId } },
      )
      .select('eleveId')
      .lean()
      .exec();
    if (!result) throw new NotFoundException();
    schoolUpdates.next({ ecoleId, eleves: [String(result.eleveId)] });
    return { ok: true };
  }
}
