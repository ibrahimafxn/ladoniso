import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { assertStudentSection, loadStudentScope } from './student-scope';

const school = new Types.ObjectId();
const section = new Types.ObjectId();
const parent = new Types.ObjectId();
const student = { ecoleId: school, sectionId: section, actif: true, parentIds: [parent] };
const teacher = { userId: 'T', roles: ['ENSEIGNANT'] };

function setup() {
  const exec = jest.fn().mockResolvedValue(student);
  const select = jest.fn().mockReturnValue({ lean: () => ({ exec }) });
  const students = { findById: jest.fn().mockReturnValue({ select }) };
  const access = { getSectionIdsForUser: jest.fn().mockResolvedValue([String(section)]) };
  const read = (caller = teacher) => loadStudentScope(
    students as never, access, 'child', String(school), caller, '2026-2027',
  );
  return { read, access, exec, select };
}

it('relit la classe après transfert et transmet l’année de consultation', async () => {
  const { read, access, exec } = setup();
  expect(await read()).toEqual({ sectionId: String(section), filter: { sectionId: section } });
  expect(access.getSectionIdsForUser).toHaveBeenCalledWith(
    'T', teacher.roles, String(school), '2026-2027',
  );
  exec.mockResolvedValue({ ...student, sectionId: new Types.ObjectId() });
  await expect(read()).rejects.toThrow(ForbiddenException);
});

it('autorise les archives familiales puis applique la révocation', async () => {
  const { read, access, exec, select } = setup();
  const family = { userId: String(parent), roles: ['PARENT'] };
  access.getSectionIdsForUser.mockResolvedValue(null);
  expect((await read(family)).filter).toEqual({});
  expect(select).toHaveBeenCalledWith(expect.stringContaining('parentIdsRevoques'));
  exec.mockResolvedValue({ ...student, parentIdsRevoques: [parent] });
  await expect(read(family)).rejects.toThrow(ForbiddenException);
});

it('refuse les dossiers absents et ceux d’une autre école avant de charger les classes', async () => {
  const { read, access, exec } = setup();
  exec.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...student, ecoleId: new Types.ObjectId() });
  await expect(read()).rejects.toThrow(NotFoundException);
  await expect(read()).rejects.toThrow(ForbiddenException);
  expect(access.getSectionIdsForUser).not.toHaveBeenCalled();
});

it('distingue la direction, les affectations multiples et une liste vide', () => {
  expect(() => assertStudentSection(undefined, null)).not.toThrow();
  expect(() => assertStudentSection(section, ['autre', String(section)])).not.toThrow();
  expect(() => assertStudentSection(section, [])).toThrow(ForbiddenException);
  expect(() => assertStudentSection(null, [String(section)])).toThrow(ForbiddenException);
  expect(() => assertStudentSection(section, ['autre'])).toThrow(ForbiddenException);
});
