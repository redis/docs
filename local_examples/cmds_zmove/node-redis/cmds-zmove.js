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

// STEP_START zmove_byscore
// REMOVE_START
await client.del(['bookmarks:{user:42}', 'batch:{user:42}:001', 'batch:{user:42}:002']);
// REMOVE_END
const res9 = await client.zAdd('bookmarks:{user:42}', [
  { score: 1699999998, value: 'bookmark:a' },
  { score: 1699999999, value: 'bookmark:b' },
  { score: 1700000000, value: 'bookmark:c' }
]);
console.log(res9);  // >>> 3

const res10 = await client.zMove(
  'bookmarks:{user:42}',
  'batch:{user:42}:001',
  { min: '-inf', max: '(1700000000' },
  { COUNT: 500 }
);
console.log(res10);
// >>> [ { value: 'bookmark:a', score: 1699999998 }, { value: 'bookmark:b', score: 1699999999 } ]

const res11 = await client.zRangeWithScores('bookmarks:{user:42}', 0, -1);
console.log(res11);  // >>> [ { value: 'bookmark:c', score: 1700000000 } ]

const res12 = await client.zMove(
  'bookmarks:{user:42}',
  'batch:{user:42}:002',
  { min: '-inf', max: '(1700000000' },
  { COUNT: 500 }
);
console.log(res12);  // >>> null
// REMOVE_START
assert.equal(res9, 3);
assert.deepEqual(res10, [
  { value: 'bookmark:a', score: 1699999998 },
  { value: 'bookmark:b', score: 1699999999 }
]);
assert.deepEqual(res11, [{ value: 'bookmark:c', score: 1700000000 }]);
assert.equal(res12, null);
await client.del(['bookmarks:{user:42}', 'batch:{user:42}:001', 'batch:{user:42}:002']);
// REMOVE_END
// STEP_END

// STEP_START zmovemember
// REMOVE_START
await client.del(['source:{example}', 'destination:{example}']);
// REMOVE_END
const res13 = await client.zAdd('source:{example}', [
  { score: 1, value: 'one' },
  { score: 2, value: 'two' }
]);
console.log(res13);  // >>> 2

const res14 = await client.zAdd('destination:{example}', [
  { score: 99, value: 'two' },
  { score: 100, value: 'retained' }
]);
console.log(res14);  // >>> 2

const res15 = await client.zMoveMember('source:{example}', 'destination:{example}', ['missing', 'two', 'two']);
console.log(res15);  // >>> [ { value: 'two', score: 2 } ]

const res16 = await client.zRangeWithScores('source:{example}', 0, -1);
console.log(res16);  // >>> [ { value: 'one', score: 1 } ]

const res17 = await client.zRangeWithScores('destination:{example}', 0, -1);
console.log(res17);  // >>> [ { value: 'two', score: 2 }, { value: 'retained', score: 100 } ]
// REMOVE_START
assert.equal(res13, 2);
assert.equal(res14, 2);
assert.deepEqual(res15, [{ value: 'two', score: 2 }]);
assert.deepEqual(res16, [{ value: 'one', score: 1 }]);
assert.deepEqual(res17, [{ value: 'two', score: 2 }, { value: 'retained', score: 100 }]);
await client.del(['source:{example}', 'destination:{example}']);
// REMOVE_END
// STEP_END

// STEP_START zmovemember_cond
// REMOVE_START
await client.del(['source:{conditional}', 'destination:{conditional}']);
// REMOVE_END
const res18 = await client.zAdd('source:{conditional}', [
  { score: 1, value: 'existing' },
  { score: 2, value: 'new' }
]);
console.log(res18);  // >>> 2

const res19 = await client.zAdd('destination:{conditional}', { score: 99, value: 'existing' });
console.log(res19);  // >>> 1

const res20 = await client.zMoveMember(
  'source:{conditional}', 'destination:{conditional}', ['existing', 'new'], { condition: 'NX' }
);
console.log(res20);  // >>> [ { value: 'new', score: 2 } ]

const res21 = await client.zScore('source:{conditional}', 'existing');
console.log(res21);  // >>> 1

const res22 = await client.zMoveMember(
  'source:{conditional}', 'destination:{conditional}', 'existing', { condition: 'XX' }
);
console.log(res22);  // >>> [ { value: 'existing', score: 1 } ]

const res23 = await client.zRangeWithScores('destination:{conditional}', 0, -1);
console.log(res23);  // >>> [ { value: 'existing', score: 1 }, { value: 'new', score: 2 } ]
// REMOVE_START
assert.equal(res18, 2);
assert.equal(res19, 1);
assert.deepEqual(res20, [{ value: 'new', score: 2 }]);
assert.equal(res21, 1);
assert.deepEqual(res22, [{ value: 'existing', score: 1 }]);
assert.deepEqual(res23, [{ value: 'existing', score: 1 }, { value: 'new', score: 2 }]);
await client.del(['source:{conditional}', 'destination:{conditional}']);
// REMOVE_END
// STEP_END

// HIDE_START
await client.close();
// HIDE_END
