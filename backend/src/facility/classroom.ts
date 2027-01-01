import { ClientSession, Connection, Types } from 'mongoose';
import {
  Facility,
  FacilitySchema,
  TypeLocal,
  UsageLocal,
} from './facility.schema';

// Une salle physique peut servir plusieurs années. Ne jamais écraser une fiche
// renseignée par la direction lors de la reconduction d'une classe.
export async function classroomFor(
  db: Connection,
  session: ClientSession,
  ecoleId: Types.ObjectId,
  classe: string,
  capacite?: number,
  localId?: Types.ObjectId | null,
) {
  const rooms = db.model<Facility>(Facility.name, FacilitySchema);
  const scope = { ecoleId, actif: true, type: TypeLocal.SALLE_CLASSE };
  const nom = 'Salle ' + classe.trim().replace(/\s+/g, ' ');
  const classeCle = nom.toLocaleLowerCase('fr');
  const linked =
    localId &&
    (await rooms.findOne({ ...scope, _id: localId }).session(session));
  if (linked) return linked;
  const existing = await rooms
    .findOne({ ...scope, classeCle })
    .session(session);
  if (existing) return existing;
  // Reconnaître également les anciennes salles préremplies sans lien.
  const legacy = await rooms
    .find({ ...scope, nom, classeCle: null })
    .collation({ locale: 'fr', strength: 2 })
    .limit(2)
    .session(session);
  if (legacy.length === 1) {
    const room = legacy[0];
    room.classeCle = classeCle;
    if (
      !room.site?.trim() ||
      !room.superficie ||
      !room.capacite ||
      !room.etat ||
      !room.sousType
    ) {
      room.aCompleter = true;
      room.capacite ??= capacite ?? null;
    }
    return legacy[0].save({ session });
  }
  const [room] = await rooms.create(
    [
      {
        ...scope,
        classeCle,
        nom,
        capacite: capacite ?? null,
        usage: UsageLocal.PEDAGOGIQUE,
        aCompleter: true,
      },
    ],
    { session },
  );
  return room;
}
