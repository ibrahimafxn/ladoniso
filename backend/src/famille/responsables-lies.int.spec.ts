import { AuthService } from '../auth/auth.service';
import { ConflictException } from '@nestjs/common';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Role } from '../common/enums/roles.enum';
import { User, UserDocument, UserSchema } from '../auth/user.schema';
import {
  Eleve,
  EleveDocument,
  EleveSchema,
  TypeResponsable,
} from '../eleves/eleve.schema';
import { CryptoService } from '../crypto/crypto.service';
import { ElevesService } from '../eleves/eleves.service';
import { FamilleService } from './famille.service';
import { ParentProfileService } from './parent-profile.service';
import { ResponsablesLiesService } from './responsables-lies.service';

describe('Coordonnées des responsables et comptes liés', () => {
  let mongo: MongoMemoryReplSet;
  const db = mongoose.createConnection();
  const ecoleId = new Types.ObjectId();
  const direction = {
    userId: 'direction',
    roles: [Role.DIRECTEUR],
    ecoleId: String(ecoleId),
  };
  const crypto = new CryptoService({
    getOrThrow: () => 'a'.repeat(64),
  } as never);
  const eleves = db.model<EleveDocument>(Eleve.name, EleveSchema);
  const users = db.model<UserDocument>(User.name, UserSchema);
  const acces = {
    assertCanAccessEleve: async () => {},
    assertScopedAccess: async () => {},
  } as never;
  const liens = new ResponsablesLiesService(eleves, users, crypto);
  const profils = new ParentProfileService(users, crypto, liens);
  const famille = new FamilleService(
    eleves,
    users,
    crypto,
    {} as never,
    acces,
    {} as never,
    {} as never,
    liens,
  );
  const fiches = new ElevesService(
    eleves,
    {} as never,
    {} as never,
    acces,
    liens,
  );

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await db.openUri(mongo.getUri());
  }, 60000);
  afterAll(async () => {
    await db.close();
    await mongo?.stop();
  });

  async function creer() {
    const uid = new Types.ObjectId();
    const email = String(uid) + '@example.org';
    await users.create({
      _id: uid,
      ecoleId: String(ecoleId),
      passwordHash: 'test',
      roles: [Role.PARENT],
      nom: 'Diallo',
      prenom: 'Awa',
      email,
    });
    const enfant = async (
      type: TypeResponsable,
      ecole = ecoleId,
      revoque = false,
    ) => {
      const eleve = await eleves.create({
        ecoleId: ecole,
        nom: 'Traoré',
        prenom: 'Dina',
        dateNaissance: new Date(),
        genre: 'Fille',
        parentIds: [uid],
        parentIdsRevoques: revoque ? [uid] : [],
        responsablesLegaux: [
          {
            type,
            userId: uid,
            nom: 'Ancien',
            prenom: 'Awa',
            email: type + '@example.org',
            situationFamiliale: 'Mariée',
            autoriteParentale: false,
          },
        ],
      });
      return String(eleve._id);
    };
    return { uid, email, id: await enfant(TypeResponsable.MERE), enfant };
  }

  it('conserve les deux e-mails et ne propage que les coordonnées aux autres enfants actifs de la même école', async () => {
    const { uid, email, id, enfant } = await creer();
    const autre = await enfant(TypeResponsable.TUTEUR);
    const horsEcole = await enfant(TypeResponsable.MERE, new Types.ObjectId());
    const revoque = await enfant(TypeResponsable.MERE, ecoleId, true);
    const [r] = await famille.getFamille(id, direction);
    expect(r).toMatchObject({
      emailConnexion: email,
      email: 'mere@example.org',
      nom: 'Diallo',
      situationFamiliale: 'Mariée',
      autoriteParentale: false,
    });
    for (const interdit of [horsEcole, revoque])
      expect(
        (await famille.getFamille(interdit, direction))[0].emailConnexion,
      ).toBeUndefined();
    expect(
      (
        await famille.getFamille(id, {
          userId: String(uid),
          roles: [Role.PARENT],
        })
      )[0].emailConnexion,
    ).toBeUndefined();

    const [modifie] = await famille.updateFamille(
      id,
      {
        responsablesLegaux: [
          {
            ...r,
            nom: 'Koné',
            telephone: '+22370000099',
            email: 'contact@example.org',
            adresse: 'Rue 1',
            situationFamiliale: 'Marié(e)',
            autoriteParentale: true,
          },
        ],
      },
      direction,
    );
    expect(modifie).toMatchObject({
      id: r.id,
      userId: String(uid),
      emailConnexion: email,
      email: 'contact@example.org',
    });
    expect(await profils.get(String(uid))).toMatchObject({
      email,
      nom: 'Koné',
      telephone: '+22370000099',
      adresse: 'Rue 1',
      situationFamiliale: 'Marié(e)',
    });
    const lire = async (cle: string) =>
      (await eleves.findById(cle).lean())!.responsablesLegaux[0];
    const tuteur = await lire(autre);
    expect(tuteur).toMatchObject({
      type: 'tuteur',
      nom: 'Koné',
      telephone: '+22370000099',
      adresse: 'Rue 1',
      email: 'tuteur@example.org',
      autoriteParentale: false,
    });
    expect(crypto.decrypt(tuteur.situationFamiliale!)).toBe('Marié(e)');
    for (const interdit of [horsEcole, revoque])
      expect((await lire(interdit)).nom).toBe('Ancien');
    expect(await users.countDocuments({ _id: uid })).toBe(1);
  });

  it('répercute le profil parent et les modifications du compte puis détecte une édition périmée', async () => {
    const { id, uid } = await creer();
    const [avant] = await famille.getFamille(id, direction);
    await profils.update(String(uid), {
      telephone: '+22370000066',
      adresse: 'Rue 2',
      qualite: 'tuteur',
      autoriteParentale: true,
    });
    await famille.updateUser(
      String(uid),
      { prenom: 'Aya', email: 'connexion@example.org' },
      direction,
    );
    const r = (await eleves.findById(id).lean())!.responsablesLegaux[0];
    expect(r).toMatchObject({
      type: 'mere',
      prenom: 'Aya',
      autoriteParentale: false,
      telephone: '+22370000066',
      adresse: 'Rue 2',
      email: 'mere@example.org',
    });
    await expect(
      famille.updateFamille(
        id,
        { responsablesLegaux: [avant] } as never,
        direction,
      ),
    ).rejects.toThrow(ConflictException);
    const fiche = await fiches.findOne(id, direction, String(ecoleId));
    expect(fiche).toMatchObject({
      responsablesLegaux: [
        {
          emailConnexion: 'connexion@example.org',
          prenom: 'Aya',
          email: 'mere@example.org',
        },
      ],
    });
    const [actuel] = await famille.getFamille(id, direction);
    const maj = await fiches.mettreAJourFiche(
      id,
      {
        responsablesLegaux: [
          {
            _id: actuel.id!,
            type: 'mere',
            nom: actuel.nom,
            prenom: 'Adja',
            versionCompte: actuel.versionCompte,
            telephone: actuel.telephone,
            adresse: actuel.adresse,
            email: actuel.email,
            situationFamiliale: 'Union libre',
          },
        ],
      },
      String(ecoleId),
      direction,
    );
    expect(maj).toMatchObject({
      responsablesLegaux: [
        {
          emailConnexion: 'connexion@example.org',
          situationFamiliale: 'Union libre',
          autoriteParentale: false,
        },
      ],
    });
    expect(await profils.get(String(uid))).toMatchObject({
      prenom: 'Adja',
      situationFamiliale: 'Union libre',
      qualite: 'tuteur',
      autoriteParentale: true,
    });
    expect(
      crypto.decrypt(
        (await eleves.findById(id).lean())!.responsablesLegaux[0]
          .situationFamiliale!,
      ),
    ).toBe('Union libre');
    await expect(
      fiches.mettreAJourFiche(
        id,
        { responsablesLegaux: [] },
        String(ecoleId),
        direction,
      ),
    ).rejects.toThrow(ConflictException);
  });
  it('synchronise le téléphone depuis Mon profil y compris son effacement', async () => {
    const { id, uid } = await creer();
    const auth = new AuthService(
      users,
      {} as never,
      { getOrThrow: () => 'test' } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      liens,
    );
    for (const telephone of ['+22370000099', '']) {
      const profil = await auth.updateMe(String(uid), { telephone });
      expect(profil).not.toHaveProperty('ecoleId');
      expect(
        (await eleves.findById(id).lean())!.responsablesLegaux[0].telephone,
      ).toBe(telephone || null);
    }
  });
});
