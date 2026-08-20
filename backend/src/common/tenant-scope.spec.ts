import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ecoleObjectId, scopedByEcole, toObjectId } from './tenant-scope';

describe('tenant-scope', () => {
  it("convertit l'école courante en ObjectId", () => {
    const id = new Types.ObjectId().toHexString();

    expect(ecoleObjectId(id).toHexString()).toBe(id);
  });

  it("refuse une école absente ou invalide", () => {
    expect(() => ecoleObjectId(null)).toThrow(ForbiddenException);
    expect(() => ecoleObjectId('invalide')).toThrow(ForbiddenException);
  });

  it('compose un filtre Mongo scopé par école', () => {
    const id = new Types.ObjectId().toHexString();

    expect(scopedByEcole(id, { actif: true })).toMatchObject({
      ecoleId: new Types.ObjectId(id),
      actif: true,
    });
  });

  it('convertit un identifiant de ressource ou lève NotFound', () => {
    const id = new Types.ObjectId().toHexString();

    expect(toObjectId(id).toHexString()).toBe(id);
    expect(() => toObjectId('bad-id', 'Classe')).toThrow(NotFoundException);
  });
});
