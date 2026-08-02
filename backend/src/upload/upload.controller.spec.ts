import { BadRequestException } from '@nestjs/common';
import { photoFileFilter } from './upload.controller';

describe('photoFileFilter', () => {
  it('accepte les images JPEG, PNG, WebP', () => {
    const cb = jest.fn();
    ['image/jpeg', 'image/png', 'image/webp'].forEach((mimetype) => {
      photoFileFilter(null, { mimetype }, cb);
      expect(cb).toHaveBeenLastCalledWith(null, true);
    });
  });

  it('rejette les types non autorisés', () => {
    const cb = jest.fn();
    photoFileFilter(null, { mimetype: 'application/pdf' }, cb);
    expect(cb).toHaveBeenCalledWith(expect.any(BadRequestException), false);
  });
});
