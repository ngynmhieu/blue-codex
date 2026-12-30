import { describe, it, expect } from 'vitest';
import { splitTitle } from './title';

describe('splitTitle', () => {
  it('splits at a colon or a dash between spaces', () => {
    expect(splitTitle('Lanterns: Hollow Bay')).toEqual({ name: 'Lanterns', rest: 'Hollow Bay' });
    expect(splitTitle('Lanterns – Hollow Bay')).toEqual({ name: 'Lanterns', rest: 'Hollow Bay' });
  });

  it('leaves a title without a second half whole', () => {
    expect(splitTitle('Lanterns')).toEqual({ name: 'Lanterns', rest: null });
    expect(splitTitle('Half-Lit Bay')).toEqual({ name: 'Half-Lit Bay', rest: null });
  });
});
