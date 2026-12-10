import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { SchoolBrandingComponent } from './school-branding.component';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { ConfirmService } from '../../core/services/confirm.service';

describe('Images école — supervision', () => {
  const school = { _id: 'school-a', nom: 'École A', logoUrl: null, logoMinioPath: null };
  const api = {
    uploadSchoolLogo: jest.fn(),
    uploadSchoolLoginVisual: jest.fn(),
    updateSchool: jest.fn(),
    getSchool: jest.fn(),
  };
  const confirm = { confirm: jest.fn() };
  let component: SchoolBrandingComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<SchoolBrandingComponent>>;
  beforeEach(() => {
    jest.clearAllMocks();
    URL.createObjectURL = jest.fn(() => 'blob:preview');
    URL.revokeObjectURL = jest.fn();
    TestBed.configureTestingModule({
      imports: [SchoolBrandingComponent],
      providers: [
        { provide: SchoolsApiService, useValue: api },
        { provide: ConfirmService, useValue: confirm },
      ],
    });
    fixture = TestBed.createComponent(SchoolBrandingComponent);
    fixture.componentRef.setInput('school', school);
    fixture.detectChanges();
    component = fixture.componentInstance;
  });
  const select = (file = new File(['image'], 'logo.png', { type: 'image/png' })) =>
    component.select({ target: { files: [file], value: 'logo.png' } } as unknown as Event, 'logo');
  it('utilise le logo DONISO par défaut puis propose un aperçu sans envoyer le fichier', () => {
    expect(component.logoSrc()).toBe('assets/icons/doniso-logo.jpg');
    select();
    expect(component.logoSrc()).toBe('blob:preview');
    expect(api.uploadSchoolLogo).not.toHaveBeenCalled();
  });
  it('refuse les formats et tailles interdits avant toute requête', () => {
    select(new File(['svg'], 'logo.svg', { type: 'image/svg+xml' }));
    expect(component.pending()).toBeNull();
    const large = new File(['x'], 'large.png', { type: 'image/png' });
    Object.defineProperty(large, 'size', { value: 6 * 1024 * 1024 });
    select(large);
    expect(component.pending()).toBeNull();
    expect(api.uploadSchoolLogo).not.toHaveBeenCalled();
  });
  it('n’envoie l’image qu’après confirmation et ne modifie que l’école courante', () => {
    const next = {
      ...school,
      logoMinioPath: 'schools/school-a/branding/logo.new.png',
      logoUrl: 'https://storage.invalid/new.png',
    };
    api.uploadSchoolLogo.mockReturnValue(of({ school: next }));
    const listener = jest.fn();
    component.updated.subscribe(listener);
    select();
    component.save();
    expect(api.uploadSchoolLogo).toHaveBeenCalledWith('school-a', expect.any(File));
    expect(listener).toHaveBeenCalledWith(next);
    expect(component.pending()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });
  it('garde la sélection après une erreur pour permettre une nouvelle tentative', () => {
    api.uploadSchoolLogo.mockReturnValue(
      throwError(() => ({ error: { message: 'Stockage indisponible' } })),
    );
    select();
    component.save();
    expect(component.pending()).not.toBeNull();
    expect(component.error()).toBe('Stockage indisponible');
    expect(component.busy()).toBe(false);
  });
  it('rétablit DONISO après confirmation, sans demander un autre logo', async () => {
    confirm.confirm.mockResolvedValue(true);
    api.updateSchool.mockReturnValue(of(school));
    await component.reset('logo');
    expect(api.updateSchool).toHaveBeenCalledWith('school-a', { logoMinioPath: null });
  });
  it('ne réinitialise pas une autre école si la navigation change pendant la confirmation', async () => {
    let accept!: (accepted: boolean) => void;
    confirm.confirm.mockReturnValue(new Promise<boolean>((resolve) => (accept = resolve)));
    const pending = component.reset('logo');
    fixture.componentRef.setInput('school', { ...school, _id: 'school-b' });
    fixture.detectChanges();
    accept(true);
    await pending;
    expect(api.updateSchool).not.toHaveBeenCalled();
  });
  it('ignore la réponse d’un téléversement qui concernait l’école précédente', () => {
    const response = new Subject<{ school: unknown }>();
    api.uploadSchoolLogo.mockReturnValue(response);
    const listener = jest.fn();
    component.updated.subscribe(listener);
    select();
    component.save();
    fixture.componentRef.setInput('school', { ...school, _id: 'school-b' });
    fixture.detectChanges();
    response.next({ school });
    response.complete();
    expect(listener).not.toHaveBeenCalled();
    expect(component.pending()).toBeNull();
  });
});
