import { validateSync } from 'class-validator';
import { UpdateSchoolDto } from './update-school.dto';

describe('UpdateSchoolDto cycles', () => {
  it('accepts the Mali cycles when editing a school', () => {
    const dto = Object.assign(new UpdateSchoolDto(), {
      cycles: ['fondamental_1', 'fondamental_2'],
    });

    expect(
      validateSync(dto).filter((error) => error.property === 'cycles'),
    ).toEqual([]);
  });

  it('rejects cycles that are not part of the configured country catalogues', () => {
    const dto = Object.assign(new UpdateSchoolDto(), {
      cycles: ['cycle_inconnu'],
    });

    expect(validateSync(dto).some((error) => error.property === 'cycles')).toBe(
      true,
    );
  });
});
