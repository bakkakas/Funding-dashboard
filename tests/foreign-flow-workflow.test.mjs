import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync(
  new URL('../.github/workflows/update-foreign-flow.yml', import.meta.url),
  'utf8',
);

test('queued foreign-flow runs resolve main when the job starts', () => {
  assert.match(
    workflow,
    /- uses: actions\/checkout@v4\n\s+with:\n\s+ref: main/,
  );
  assert.match(workflow, /group: update-market-flows/);
  assert.match(workflow, /cancel-in-progress: false/);
});
