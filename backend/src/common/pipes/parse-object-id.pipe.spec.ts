import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ParseObjectIdPipe } from './parse-object-id.pipe';

describe('ParseObjectIdPipe', () => {
  const pipe = new ParseObjectIdPipe();

  it('accepte un ObjectId valide et le retourne tel quel', () => {
    const id = new Types.ObjectId().toString();
    expect(pipe.transform(id)).toBe(id);
  });

  it('rejette une chaîne non-ObjectId', () => {
    expect(() => pipe.transform('pas-un-id')).toThrow(BadRequestException);
  });

  it('rejette une chaîne vide', () => {
    expect(() => pipe.transform('')).toThrow(BadRequestException);
  });
});
