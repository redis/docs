// EXAMPLE: cmds_zmove
// HIDE_START
import assert from 'node:assert';
import { createClient } from 'redis';

const client = createClient();
await client.connect();
// HIDE_END

// STEP_START zmove
// REMOVE_START
await client.del(['scores:{example}', 'moved:{example}']);
// REMOVE_END
const res1 = await client.zAdd('scores:{example}', [
  { score: 1, value: 'one' },
  { score: 2, value: 'two' },
  { score: 3, value: 'three' }
]);
console.log(res1);  // >>> 3

const res2 = await client.zAdd('moved:{example}', [
  { score: 99, value: 'one' },
  { score: 100, value: 'retained' }
]);
console.log(res2);  // >>> 2

const res3 = await client.zMove('scores:{example}', 'moved:{example}', 'MIN');
console.log(res3);  // >>> [ { value: 'one', score: 1 } ]

const res4 = await client.zMove('scores:{example}', 'moved:{example}', 'MAX');
console.log(res4);  // >>> [ { value: 'three', score: 3 } ]

const res5 = await client.zRangeWithScores('moved:{example}', 0, -1);
console.log(res5);
// >>> [ { value: 'one', score: 1 }, { value: 'three', score: 3 }, { value: 'retained', score: 100 } ]

const res6 = await client.zRangeWithScores('scores:{example}', 0, -1);
console.log(res6);  // >>> [ { value: 'two', score: 2 } ]
// REMOVE_START
assert.equal(res1, 3);
assert.equal(res2, 2);
assert.deepEqual(res3, [{ value: 'one', score: 1 }]);
assert.deepEqual(res4, [{ value: 'three', score: 3 }]);
assert.deepEqual(res5, [
  { value: 'one', score: 1 },
  { value: 'three', score: 3 },
  { value: 'retained', score: 100 }
]);
assert.deepEqual(res6, [{ value: 'two', score: 2 }]);
await client.del(['scores:{example}', 'moved:{example}']);
// REMOVE_END
// STEP_END

// STEP_START bzmove
// REMOVE_START
await client.del(['ready:{example}', 'processing:{example}']);
// REMOVE_END
const res7 = await client.zAdd('ready:{example}', [
  { score: 1, value: 'first' },
  { score: 2, value: 'second' }
]);
console.log(res7);  // >>> 2

const res8 = await client.bzMove('ready:{example}', 'processing:{example}', 'MIN', 1, { COUNT: 3 });
console.log(res8);  // >>> [ { value: 'first', score: 1 }, { value: 'second', score: 2 } ]
// REMOVE_START
assert.equal(res7, 2);
assert.deepEqual(res8, [
  { value: 'first', score: 1 },
  { value: 'second', score: 2 }
]);
await client.del(['ready:{example}', 'processing:{example}']);
// REMOVE_END
// STEP_END

// HIDE_START
await client.close();
// HIDE_END
