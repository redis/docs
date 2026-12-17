// EXAMPLE: bitfield_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bike:1:stats');
// REMOVE_END

// STEP_START bf
const res1 = await redis.bitfield('bike:1:stats', 'SET', 'u32', '#0', 1000);
console.log(res1);  // >>> [ 0 ]

// ioredis types BITFIELD with one operation per call, so send several
// operations in one atomic command with call().
const res2 = await redis.call(
  'BITFIELD', 'bike:1:stats',
  'INCRBY', 'u32', '#0', -50,
  'INCRBY', 'u32', '#1', 1
);
console.log(res2);  // >>> [ 950, 1 ]

const res3 = await redis.call(
  'BITFIELD', 'bike:1:stats',
  'INCRBY', 'u32', '#0', 500,
  'INCRBY', 'u32', '#1', 1
);
console.log(res3);  // >>> [ 1450, 2 ]

const res4 = await redis.call('BITFIELD', 'bike:1:stats', 'GET', 'u32', '#0', 'GET', 'u32', '#1');
console.log(res4);  // >>> [ 1450, 2 ]
// STEP_END

// REMOVE_START
assert.deepEqual(res1, [0]);
assert.deepEqual(res2, [950, 1]);
assert.deepEqual(res3, [1450, 2]);
assert.deepEqual(res4, [1450, 2]);
await redis.del('bike:1:stats');
redis.disconnect();
// REMOVE_END
