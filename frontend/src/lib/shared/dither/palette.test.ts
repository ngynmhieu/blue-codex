import { beforeEach, describe, expect, test } from 'vitest';
import { readPalette } from './palette';

beforeEach(() => {
  const style = document.documentElement.style;
  style.setProperty('--night-100', '#0e1530');
  style.setProperty('--field-700', '#121c66');
  style.setProperty('--lapis', '#7f8fd6');
  style.setProperty('--gold', '#d9ae55');
});

describe('readPalette', () => {
  test('reads the three tones from CSS variables', () => {
    expect(readPalette('night')).toEqual([[14, 21, 48], [127, 143, 214], [217, 174, 85]]);
    expect(readPalette('field')[0]).toEqual([18, 28, 102]);
  });

  test('a missing variable gives black', () => {
    const detached = document.createElement('div');
    expect(readPalette('night', detached)).toEqual([[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  });

  test('reads from the element given, when it sets its own gold', () => {
    const el = document.createElement('div');
    el.style.setProperty('--gold', '#f0c977');
    expect(readPalette('night', el)[2]).toEqual([240, 201, 119]);
  });
});
