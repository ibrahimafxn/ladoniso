import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { EleveDocument } from '../eleves/eleve.schema';
import { SectionDocument } from '../sections/section.schema';

/** The section write makes concurrent admissions conflict and retry in MongoDB. */
export async function assignStudentToSection(
  students: Model<EleveDocument>,
  sections: Model<SectionDocument>,
  input: {
    studentId: string;
    sectionId: string;
    schoolId?: string | null;
    year?: string;
    activate?: boolean;
  },
) {
  const session = await students.db.startSession();
  try {
    return await session.withTransaction(async () => {
      const student = await students
        .findOne({
          _id: new Types.ObjectId(input.studentId),
          ...(input.schoolId
            ? { ecoleId: new Types.ObjectId(input.schoolId) }
            : {}),
        })
        .session(session)
        .lean()
        .exec();
      if (!student) throw new NotFoundException('Élève introuvable');
      // A real write, not a read lock: two transactions targeting the same
      // section cannot both commit from the same capacity snapshot.
      const section = await sections
        .findOneAndUpdate(
          {
            _id: new Types.ObjectId(input.sectionId),
            ecoleId: student.ecoleId,
          },
          { $inc: { affectationVersion: 1 } },
          { session, returnDocument: 'after' },
        )
        .lean()
        .exec();
      if (!section) throw new NotFoundException('Section introuvable');
      if (!section.active)
        throw new BadRequestException(
          `La section "${section.nom}" est archivée ou inactive.`,
        );
      if (input.year && section.anneeScol !== input.year) {
        throw new BadRequestException(
          `La section "${section.nom}" n'appartient pas à l'année ${input.year}`,
        );
      }
      const enrolled = await students
        .countDocuments({
          ecoleId: student.ecoleId,
          sectionId: section._id,
          actif: true,
          _id: { $ne: student._id },
        })
        .session(session)
        .exec();
      if (enrolled >= section.capacite) {
        throw new BadRequestException(
          `La section "${section.nom}" est complète (${section.capacite} élèves max)`,
        );
      }
      await students
        .findByIdAndUpdate(
          student._id,
          {
            sectionId: section._id,
            ...(input.activate ? { actif: true } : {}),
          },
          { session },
        )
        .exec();
      return {
        message: `Élève ${input.activate ? 'inscrit' : 'transféré'} en ${section.nom}${input.year ? ` (${input.year})` : ''}`,
        sectionId: input.sectionId,
      };
    });
  } finally {
    await session.endSession();
  }
}
