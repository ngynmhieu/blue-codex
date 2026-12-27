import assert from 'node:assert/strict';
import test from 'node:test';
import { manifest, notesOf } from './release.mjs';

const LOG = '# Changes\r\n\r\n## 0.10.0\r\n\r\n- Ten\r\n\r\n## 0.1.0\r\n\r\n- One\r\n- Two\r\n\r\n## 0.0.1\r\n';

test('finds what a version changed', () => {
  assert.equal(notesOf(LOG, '0.1.0'), '- One\n- Two');
  assert.equal(notesOf(LOG, '0.10.0'), '- Ten');
});

test('has nothing for a version that is missing or empty', () => {
  assert.equal(notesOf(LOG, '0.2.0'), null);
  assert.equal(notesOf(LOG, '0.0.1'), null);
});

test('tells the app where the installer is and how it is signed', () => {
  const about = manifest({ version: '0.2.0', notes: '- New', signature: 'abc', url: 'https://x/y.exe', date: new Date(0) });
  assert.deepEqual(about, {
    version: '0.2.0',
    notes: '- New',
    pub_date: '1970-01-01T00:00:00.000Z',
    platforms: { 'windows-x86_64': { signature: 'abc', url: 'https://x/y.exe' } },
  });
});
