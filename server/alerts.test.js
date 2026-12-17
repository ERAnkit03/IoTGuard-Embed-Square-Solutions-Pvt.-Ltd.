const test = require('node:test');
const assert = require('node:assert');
const { nextAlertState } = require('./alerts');

test('raises once, holds, then clears', () => {
  assert.deepStrictEqual(nextAlertState(false, 0.8, 0.7), { active: true, raise: true });
  assert.deepStrictEqual(nextAlertState(true, 0.6, 0.7), { active: true, raise: false });
  assert.deepStrictEqual(nextAlertState(true, 0.4, 0.7), { active: false, raise: false });
});
