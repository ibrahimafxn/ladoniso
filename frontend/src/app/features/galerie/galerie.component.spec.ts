import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { GalerieApiService, GaleriePhoto } from '../../core/services/galerie-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';
import { GalerieComponent } from './galerie.component';

describe('Galerie — publication et suppression', () => {
  const perso = {
    _id: '1',
    ecoleId: 'ecole',
    album: 'Sortie',
    uploadedBy: 'moi',
    type: 'video',
    createdAt: '2026-10-01',
    url: 'video.mp4',
  } as GaleriePhoto;
  const autre = { ...perso, _id: '2', uploadedBy: 'direction', type: 'photo' } as GaleriePhoto;

  function render(role = 'ENSEIGNANT') {
    const api = { addPhoto: jest.fn(), delete: jest.fn(() => of({})), deleteAlbum: jest.fn(() => of({})) };
    const confirm = jest.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [GalerieComponent],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: () => ({ userId: 'moi', ecoleId: 'ecole' }),
            hasRole: (r: string) => role === r,
          },
        },
        { provide: GalerieApiService, useValue: api },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: TranslationService, useValue: translationStub() },
      ],
    });
    const fixture = TestBed.createComponent(GalerieComponent);
    const comp = fixture.componentInstance;
    for (const method of ['loadData', 'loadFavoris', 'loadDerniereVisite'] as const) {
      jest.spyOn(comp as any, method).mockImplementation(() => {});
    }
    comp.photos.set([perso, autre]);
    comp.filterAlbum.set('Sortie');
    fixture.detectChanges();
    return { fixture, comp, api, confirm };
  }

  it('arrête le lot sur un 401 définitif sans perdre les médias ni les légendes', async () => {
    const { comp, api } = render();
    const files = ['a', 'b'].map(name => ({
      file: new File([name], name + '.jpg'), preview: name, legende: name,
    }));
    comp.showForm.set(true);
    comp.formAlbum.set('Sortie');
    comp.selectedFiles.set(files);
    api.addPhoto.mockReturnValue(throwError(() => ({ status: 401 })));
    await comp.uploadPhotos();
    expect(api.addPhoto).toHaveBeenCalledTimes(1);
    expect(comp.selectedFiles()).toEqual(files);
    expect(comp.showForm()).toBe(true);
    expect(comp.error()).toContain('Reconnectez-vous');
    expect(comp.uploading()).toBe(false);
  });

  it('ne propose que la suppression de sa vidéo et refuse les appels directs interdits', async () => {
    const { fixture, comp, api, confirm } = render();
    expect(fixture.nativeElement.querySelectorAll('.galerie-delete-btn')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.btn-delete-album')).toBeNull();
    await comp.deletePhoto(autre);
    await comp.deleteAlbum('Sortie');
    expect(confirm).not.toHaveBeenCalled();
    expect(api.deleteAlbum).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    await comp.deletePhoto(perso);
    expect(api.delete).toHaveBeenCalledWith('1');
    expect(comp.photos()).toEqual([autre]);
  });

  it('autorise un album personnel, jamais une ancienne publication sans auteur', async () => {
    const { comp, api } = render();
    expect(comp.canDeletePhoto({ ...perso, uploadedBy: '' })).toBe(false);
    comp.photos.set([perso]);
    await comp.deleteAlbum('Sortie');
    expect(api.deleteAlbum).toHaveBeenCalledWith('Sortie');
  });

  it.each(['DIRECTEUR', 'ADMIN'])('conserve la modération de son école pour %s', (role) => {
    const { comp } = render(role);
    expect(comp.canDeletePhoto(autre)).toBe(true);
    expect(comp.canDeleteAlbum('Sortie')).toBe(true);
    expect(comp.canDeletePhoto({ ...autre, ecoleId: 'autre' })).toBe(false);
  });
});
