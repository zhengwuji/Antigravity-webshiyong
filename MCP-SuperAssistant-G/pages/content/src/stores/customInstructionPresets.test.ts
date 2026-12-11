import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createDefaultPresetsState,
  createPreset,
  deletePreset,
  getActivePreset,
  renamePreset,
  sanitizePresetsState,
  selectPreset,
  updatePresetContent,
} from './customInstructionPresets';

test('customInstructionPresets lifecycle: create, switch, update, rename, delete, sanitize', () => {
  let state = createDefaultPresetsState('initial rule', 'Default');
  assert.equal(state.presets.length, 1);
  assert.equal(getActivePreset(state).content, 'initial rule');

  // Create second preset and verify it becomes active
  state = createPreset(state, 'Code Review', 'Review strictly for security issues.');
  assert.equal(state.presets.length, 2);
  assert.equal(getActivePreset(state).name, 'Code Review');
  assert.equal(getActivePreset(state).content, 'Review strictly for security issues.');

  // Update active preset content
  const reviewId = state.activePresetId;
  state = updatePresetContent(state, reviewId, 'Updated review rules');
  assert.equal(getActivePreset(state).content, 'Updated review rules');

  // Rename preset
  state = renamePreset(state, reviewId, 'Strict Review');
  assert.equal(getActivePreset(state).name, 'Strict Review');

  // Switch back to default preset
  state = selectPreset(state, 'default');
  assert.equal(getActivePreset(state).id, 'default');
  assert.equal(getActivePreset(state).content, 'initial rule');

  // Delete non-active preset keeps active preset intact
  state = deletePreset(state, reviewId);
  assert.equal(state.presets.length, 1);
  assert.equal(state.activePresetId, 'default');

  // Cannot delete the last remaining preset
  const afterLastDelete = deletePreset(state, 'default');
  assert.equal(afterLastDelete.presets.length, 1);

  // Sanitize handles invalid activePresetId and strips malformed entries
  const sanitized = sanitizePresetsState({
    presets: [
      { id: 'a', name: '  Alpha  ', content: 'hello', updatedAt: 100 },
      { id: 'a', name: 'Duplicate ID', content: 'ignored' },
      { id: '', name: 'Empty ID', content: 'ignored' },
      { id: 'b', name: 'Beta', content: 'world' },
    ],
    activePresetId: 'missing',
  });
  assert.ok(sanitized);
  assert.equal(sanitized.presets.length, 2);
  assert.equal(sanitized.presets[0].name, 'Alpha');
  assert.equal(sanitized.activePresetId, 'a');
});
