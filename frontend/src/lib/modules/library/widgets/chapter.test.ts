import { expect, it } from 'vitest';
import { chapterName } from './chapter';

it('says only the number of a covered chapter', () => {
  expect(chapterName('Chapter 2: The long night')).toEqual({ title: 'Chapter 2: The long night', covered: 'Chapter 2', numeral: 'II' });
  expect(chapterName('Prologue: At the abbey')).toMatchObject({ covered: 'Prologue', numeral: '' });
  expect(chapterName('Act 14 — Home')).toMatchObject({ covered: 'Act 14', numeral: 'XIV' });
});

it('never shows a title that is all story', () => {
  expect(chapterName('The king dies')).toMatchObject({ covered: 'A chapter', numeral: '' });
});
