import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filamentField, FIELD_SIZE } from '../src/simulation/filaments.ts';

test('the disk field is deterministic, has contrast, and tiles in both dimensions', () => {
  const field = filamentField();
  assert.equal(field.length, FIELD_SIZE ** 2 * 4);
  assert.deepEqual(field, filamentField());
  // A periodic texture's first and last samples are neighbors, not duplicates.
  // Compare the step at the wrap to neighboring interior steps on the same axis.
  for (let channel = 0; channel < 4; channel++) {
    for (const vertical of [false,true]) {
      const at = (i: number, j: number) => field[4 * (vertical ? j * FIELD_SIZE + i : i * FIELD_SIZE + j) + channel];
      let seam = 0, contrast = 0, internal = 0;
      for (let i = 0; i < FIELD_SIZE; i++) {
        seam += Math.abs(at(i,0) - at(i,FIELD_SIZE - 1));
        contrast += Math.abs(at(i,0) - at(i,FIELD_SIZE / 2));
        internal += Math.abs(at(i,0) - at(i,1)) + Math.abs(at(i,FIELD_SIZE - 2) - at(i,FIELD_SIZE - 1));
      }
      assert.ok(contrast / FIELD_SIZE > 26, 'flat texture channel');
      assert.ok(seam <= internal * 1.8, 'an artificial line at a tile boundary');
    }
  }
});
