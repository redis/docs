// EXAMPLE: ss_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('racer_scores', 'bookmarks:{user:42}', 'batch:{user:42}:001');
// REMOVE_END

// STEP_START zadd
const res1 = await redis.zadd('racer_scores', 10, 'Norem');
console.log(res1);  // >>> 1

const res2 = await redis.zadd('racer_scores', 12, 'Castilla');
console.log(res2);  // >>> 1

const res3 = await redis.zadd(
  'racer_scores',
  8, 'Sam-Bodden',
  10, 'Royce',
  6, 'Ford',
  14, 'Prickett'
);
console.log(res3);  // >>> 4
// STEP_END

// REMOVE_START
assert.equal(res1, 1);
assert.equal(res2, 1);
assert.equal(res3, 4);
assert.equal(await redis.zcard('racer_scores'), 6);
// REMOVE_END

// STEP_START zrange
const res4 = await redis.zrange('racer_scores', 0, -1);
console.log(res4);
// >>> [ 'Ford', 'Sam-Bodden', 'Norem', 'Royce', 'Castilla', 'Prickett' ]

const res5 = await redis.zrange('racer_scores', 0, -1, 'REV');
console.log(res5);
// >>> [ 'Prickett', 'Castilla', 'Royce', 'Norem', 'Sam-Bodden', 'Ford' ]
// STEP_END

// REMOVE_START
assert.deepEqual(res4, ['Ford', 'Sam-Bodden', 'Norem', 'Royce', 'Castilla', 'Prickett']);
assert.deepEqual(res5, ['Prickett', 'Castilla', 'Royce', 'Norem', 'Sam-Bodden', 'Ford']);
// REMOVE_END

// STEP_START zrange_withscores
const res6 = await redis.zrange('racer_scores', 0, -1, 'WITHSCORES');
console.log(res6);
// >>> [
// >>>   'Ford',       '6',
// >>>   'Sam-Bodden', '8',
// >>>   'Norem',      '10',
// >>>   'Royce',      '10',
// >>>   'Castilla',   '12',
// >>>   'Prickett',   '14'
// >>> ]
// STEP_END

// REMOVE_START
assert.deepEqual(res6, [
  'Ford', '6', 'Sam-Bodden', '8', 'Norem', '10',
  'Royce', '10', 'Castilla', '12', 'Prickett', '14'
]);
// REMOVE_END

// STEP_START zrangebyscore
const res7 = await redis.zrange('racer_scores', '-inf', 10, 'BYSCORE');
console.log(res7);  // >>> [ 'Ford', 'Sam-Bodden', 'Norem', 'Royce' ]
// STEP_END

// REMOVE_START
assert.deepEqual(res7, ['Ford', 'Sam-Bodden', 'Norem', 'Royce']);
// REMOVE_END

// STEP_START zremrangebyscore
const res8 = await redis.zrem('racer_scores', 'Castilla');
console.log(res8);  // >>> 1

const res9 = await redis.zremrangebyscore('racer_scores', '-inf', 9);
console.log(res9);  // >>> 2

// REMOVE_START
assert.equal(res8, 1);
assert.equal(res9, 2);
// REMOVE_END

const res10 = await redis.zrange('racer_scores', 0, -1);
console.log(res10);  // >>> [ 'Norem', 'Royce', 'Prickett' ]
// STEP_END

// REMOVE_START
assert.deepEqual(res10, ['Norem', 'Royce', 'Prickett']);
assert.equal(await redis.zcard('racer_scores'), 3);
// REMOVE_END

// STEP_START zrank
// Recreate the three remaining racers so this example runs on its own.
await redis.del('racer_scores');
await redis.zadd('racer_scores', 10, 'Norem', 10, 'Royce', 14, 'Prickett');

const res11 = await redis.zrank('racer_scores', 'Norem');
console.log(res11);  // >>> 0

const res12 = await redis.zrevrank('racer_scores', 'Norem');
console.log(res12);  // >>> 2
// STEP_END

// REMOVE_START
assert.equal(res11, 0);
assert.equal(res12, 2);
// REMOVE_END

// STEP_START zadd_lex
const res13 = await redis.zadd(
  'racer_scores',
  0, 'Norem',
  0, 'Sam-Bodden',
  0, 'Royce',
  0, 'Ford',
  0, 'Prickett',
  0, 'Castilla'
);
console.log(res13);  // >>> 3

// REMOVE_START
assert.equal(res13, 3);
// REMOVE_END

const res14 = await redis.zrange('racer_scores', 0, -1);
console.log(res14);
// >>> [ 'Castilla', 'Ford', 'Norem', 'Prickett', 'Royce', 'Sam-Bodden' ]

const res15 = await redis.zrange('racer_scores', '[A', '[L', 'BYLEX');
console.log(res15);  // >>> [ 'Castilla', 'Ford' ]
// STEP_END

// REMOVE_START
assert.deepEqual(res14, ['Castilla', 'Ford', 'Norem', 'Prickett', 'Royce', 'Sam-Bodden']);
assert.deepEqual(res15, ['Castilla', 'Ford']);
// REMOVE_END

// STEP_START leaderboard
const res16 = await redis.zadd('racer_scores', 100, 'Wood');
console.log(res16);  // >>> 1

const res17 = await redis.zadd('racer_scores', 100, 'Henshaw');
console.log(res17);  // >>> 1

const res18 = await redis.zadd('racer_scores', 150, 'Henshaw');
console.log(res18);  // >>> 0

const res19 = await redis.zincrby('racer_scores', 50, 'Wood');
console.log(res19);  // >>> '150'

const res20 = await redis.zincrby('racer_scores', 50, 'Henshaw');
console.log(res20);  // >>> '200'
// STEP_END

// REMOVE_START
assert.equal(res16, 1);
assert.equal(res17, 1);
assert.equal(res18, 0);
assert.equal(res19, '150');
assert.equal(res20, '200');
// REMOVE_END

// STEP_START zmove
await redis.del('bookmarks:{user:42}', 'batch:{user:42}:001');

const res21 = await redis.zadd(
  'bookmarks:{user:42}',
  1699990000, 'page:1',
  1699995000, 'page:2',
  1700000500, 'page:3'
);
console.log(res21);  // >>> 3

const res22 = await redis.zmove(
  'bookmarks:{user:42}',
  'batch:{user:42}:001',
  'BYSCORE',
  '-inf',
  '(1700000000',
  'COUNT',
  500
);
console.log(res22);
// >>> [ [ 'page:1', '1699990000' ], [ 'page:2', '1699995000' ] ]

const res23 = await redis.zrange('bookmarks:{user:42}', 0, -1, 'WITHSCORES');
console.log(res23);  // >>> [ 'page:3', '1700000500' ]

const res24 = await redis.zrange('batch:{user:42}:001', 0, -1, 'WITHSCORES');
console.log(res24);
// >>> [ 'page:1', '1699990000', 'page:2', '1699995000' ]
// STEP_END

// REMOVE_START
assert.equal(res21, 3);
assert.deepEqual(res22, [['page:1', '1699990000'], ['page:2', '1699995000']]);
assert.deepEqual(res23, ['page:3', '1700000500']);
assert.deepEqual(res24, ['page:1', '1699990000', 'page:2', '1699995000']);
await redis.del('racer_scores', 'bookmarks:{user:42}', 'batch:{user:42}:001');
redis.disconnect();
// REMOVE_END
