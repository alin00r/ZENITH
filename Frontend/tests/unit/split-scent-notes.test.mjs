import test from 'node:test';
import assert from 'node:assert/strict';
import { splitScentNotes } from '../../src/app/features/storefront/utils/scent-notes.ts';

test('splits pasted notes with English and Arabic separators, retaining compound names', () => {
  assert.deepEqual(splitScentNotes('Cardamom , hel، mm; White musk\nVanilla'), [
    'Cardamom',
    'hel',
    'mm',
    'White musk',
    'Vanilla',
  ]);
  assert.deepEqual(splitScentNotes(' ، , ; '), []);
});
