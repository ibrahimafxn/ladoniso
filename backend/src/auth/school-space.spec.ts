import { ForbiddenException } from '@nestjs/common';
import { schoolSpaceRoles } from './school-space';

describe('Contexte scolaire authentifié', () => {
  it('ne donne jamais de rôle supplémentaire', () => {
    expect(schoolSpaceRoles(['PARENT'], 'staff')).toEqual(['PARENT']);
    expect(schoolSpaceRoles(['ENSEIGNANT'], 'family')).toEqual(['ENSEIGNANT']);
  });

  it('sépare les droits professionnels et familiaux', () => {
    const roles = ['PARENT', 'ENSEIGNANT'];
    expect(schoolSpaceRoles(roles, 'family')).toEqual(['PARENT']);
    expect(schoolSpaceRoles(roles, 'staff')).toEqual(['ENSEIGNANT']);
    expect(schoolSpaceRoles(roles, undefined)).toEqual(roles);
    expect(() => schoolSpaceRoles(roles, 'ADMIN')).toThrow(ForbiddenException);
  });
});
