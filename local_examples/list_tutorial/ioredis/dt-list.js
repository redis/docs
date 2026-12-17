// EXAMPLE: list_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bikes:repairs', 'bikes:finished', 'new_bikes');
// REMOVE_END

// STEP_START queue
const res1 = await redis.lpush('bikes:repairs', 'bike:1');
console.log(res1);  // >>> 1

const res2 = await redis.lpush('bikes:repairs', 'bike:2');
console.log(res2);  // >>> 2

const res3 = await redis.rpop('bikes:repairs');
console.log(res3);  // >>> bike:1

const res4 = await redis.rpop('bikes:repairs');
console.log(res4);  // >>> bike:2
// STEP_END

// REMOVE_START
assert.equal(res1, 1);
assert.equal(res2, 2);
assert.equal(res3, 'bike:1');
assert.equal(res4, 'bike:2');
// REMOVE_END

// HIDE_START
await redis.del('bikes:repairs');
// HIDE_END

// STEP_START stack
const res5 = await redis.lpush('bikes:repairs', 'bike:1');
console.log(res5);  // >>> 1

const res6 = await redis.lpush('bikes:repairs', 'bike:2');
console.log(res6);  // >>> 2

const res7 = await redis.lpop('bikes:repairs');
console.log(res7);  // >>> bike:2

const res8 = await redis.lpop('bikes:repairs');
console.log(res8);  // >>> bike:1
// STEP_END

// REMOVE_START
assert.equal(res5, 1);
assert.equal(res6, 2);
assert.equal(res7, 'bike:2');
assert.equal(res8, 'bike:1');
// REMOVE_END

// HIDE_START
await redis.del('bikes:repairs');
// HIDE_END

// STEP_START llen
const res9 = await redis.llen('bikes:repairs');
console.log(res9);  // >>> 0
// STEP_END

// REMOVE_START
assert.equal(res9, 0);
// REMOVE_END

// HIDE_START
await redis.del('bikes:repairs', 'bikes:finished');
// HIDE_END

// STEP_START lmove_lrange
const res10 = await redis.lpush('bikes:repairs', 'bike:1');
console.log(res10);  // >>> 1

const res11 = await redis.lpush('bikes:repairs', 'bike:2');
console.log(res11);  // >>> 2

const res12 = await redis.lmove('bikes:repairs', 'bikes:finished', 'LEFT', 'LEFT');
console.log(res12);  // >>> bike:2

const res13 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res13);  // >>> [ 'bike:1' ]

const res14 = await redis.lrange('bikes:finished', 0, -1);
console.log(res14);  // >>> [ 'bike:2' ]
// STEP_END

// REMOVE_START
assert.equal(res10, 1);
assert.equal(res11, 2);
assert.equal(res12, 'bike:2');
assert.deepEqual(res13, ['bike:1']);
assert.deepEqual(res14, ['bike:2']);
// REMOVE_END

// STEP_START lpush_rpush
await redis.del('bikes:repairs');

const res15 = await redis.rpush('bikes:repairs', 'bike:1');
console.log(res15);  // >>> 1

const res16 = await redis.rpush('bikes:repairs', 'bike:2');
console.log(res16);  // >>> 2

const res17 = await redis.lpush('bikes:repairs', 'bike:important_bike');
console.log(res17);  // >>> 3

const res18 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res18);  // >>> [ 'bike:important_bike', 'bike:1', 'bike:2' ]
// STEP_END

// REMOVE_START
assert.equal(res15, 1);
assert.equal(res16, 2);
assert.equal(res17, 3);
assert.deepEqual(res18, ['bike:important_bike', 'bike:1', 'bike:2']);
// REMOVE_END

// STEP_START variadic
await redis.del('bikes:repairs');

const res19 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3');
console.log(res19);  // >>> 3

const res20 = await redis.lpush('bikes:repairs', 'bike:important_bike', 'bike:very_important_bike');
console.log(res20);  // >>> 5

const res21 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res21);
// >>> [
// >>>   'bike:very_important_bike',
// >>>   'bike:important_bike',
// >>>   'bike:1',
// >>>   'bike:2',
// >>>   'bike:3'
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res19, 3);
assert.equal(res20, 5);
assert.deepEqual(res21, [
  'bike:very_important_bike',
  'bike:important_bike',
  'bike:1',
  'bike:2',
  'bike:3'
]);
// REMOVE_END

// STEP_START lpop_rpop
await redis.del('bikes:repairs');

const res22 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3');
console.log(res22);  // >>> 3

const res23 = await redis.rpop('bikes:repairs');
console.log(res23);  // >>> bike:3

const res24 = await redis.lpop('bikes:repairs');
console.log(res24);  // >>> bike:1

const res25 = await redis.rpop('bikes:repairs');
console.log(res25);  // >>> bike:2

const res26 = await redis.rpop('bikes:repairs');
console.log(res26);  // >>> null
// STEP_END

// REMOVE_START
assert.equal(res22, 3);
assert.equal(res23, 'bike:3');
assert.equal(res24, 'bike:1');
assert.equal(res25, 'bike:2');
assert.equal(res26, null);
// REMOVE_END

// STEP_START ltrim
await redis.del('bikes:repairs');

const res27 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3', 'bike:4', 'bike:5');
console.log(res27);  // >>> 5

const res28 = await redis.ltrim('bikes:repairs', 0, 2);
console.log(res28);  // >>> OK

const res29 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res29);  // >>> [ 'bike:1', 'bike:2', 'bike:3' ]
// STEP_END

// REMOVE_START
assert.equal(res27, 5);
assert.equal(res28, 'OK');
assert.deepEqual(res29, ['bike:1', 'bike:2', 'bike:3']);
// REMOVE_END

// STEP_START ltrim_end_of_list
await redis.del('bikes:repairs');

const res30 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3', 'bike:4', 'bike:5');
console.log(res30);  // >>> 5

const res31 = await redis.ltrim('bikes:repairs', -3, -1);
console.log(res31);  // >>> OK

const res32 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res32);  // >>> [ 'bike:3', 'bike:4', 'bike:5' ]
// STEP_END

// REMOVE_START
assert.equal(res30, 5);
assert.equal(res31, 'OK');
assert.deepEqual(res32, ['bike:3', 'bike:4', 'bike:5']);
// REMOVE_END

// STEP_START brpop
await redis.del('bikes:repairs');

const res33 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2');
console.log(res33);  // >>> 2

const res34 = await redis.brpop('bikes:repairs', 1);
console.log(res34);  // >>> [ 'bikes:repairs', 'bike:2' ]

const res35 = await redis.brpop('bikes:repairs', 1);
console.log(res35);  // >>> [ 'bikes:repairs', 'bike:1' ]

const res36 = await redis.brpop('bikes:repairs', 1);
console.log(res36);  // >>> null
// STEP_END

// REMOVE_START
assert.equal(res33, 2);
assert.deepEqual(res34, ['bikes:repairs', 'bike:2']);
assert.deepEqual(res35, ['bikes:repairs', 'bike:1']);
assert.equal(res36, null);
// REMOVE_END

// STEP_START rule_1
const res37 = await redis.del('new_bikes');
console.log(res37);  // >>> 0

const res38 = await redis.lpush('new_bikes', 'bike:1', 'bike:2', 'bike:3');
console.log(res38);  // >>> 3
// STEP_END

// REMOVE_START
assert.equal(res37, 0);
assert.equal(res38, 3);
// REMOVE_END

// STEP_START rule_1.1
await redis.del('new_bikes');

const res39 = await redis.set('new_bikes', 'bike:1');
console.log(res39);  // >>> OK

const res40 = await redis.type('new_bikes');
console.log(res40);  // >>> string

try {
  await redis.lpush('new_bikes', 'bike:2', 'bike:3');
} catch (e) {
  console.log(e.message);
  // >>> WRONGTYPE Operation against a key holding the wrong kind of value
}
// STEP_END

// REMOVE_START
assert.equal(res39, 'OK');
assert.equal(res40, 'string');
await assert.rejects(redis.lpush('new_bikes', 'bike:2', 'bike:3'), /WRONGTYPE/);
await redis.del('new_bikes');
// REMOVE_END

// STEP_START rule_2
await redis.del('bikes:repairs');

const res41 = await redis.lpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3');
console.log(res41);  // >>> 3

const res42 = await redis.exists('bikes:repairs');
console.log(res42);  // >>> 1

const res43 = await redis.lpop('bikes:repairs');
console.log(res43);  // >>> bike:3

const res44 = await redis.lpop('bikes:repairs');
console.log(res44);  // >>> bike:2

const res45 = await redis.lpop('bikes:repairs');
console.log(res45);  // >>> bike:1

const res46 = await redis.exists('bikes:repairs');
console.log(res46);  // >>> 0
// STEP_END

// REMOVE_START
assert.equal(res41, 3);
assert.equal(res42, 1);
assert.equal(res43, 'bike:3');
assert.equal(res44, 'bike:2');
assert.equal(res45, 'bike:1');
assert.equal(res46, 0);
// REMOVE_END

// STEP_START rule_3
await redis.del('bikes:repairs');

const res47 = await redis.llen('bikes:repairs');
console.log(res47);  // >>> 0

const res48 = await redis.lpop('bikes:repairs');
console.log(res48);  // >>> null
// STEP_END

// REMOVE_START
assert.equal(res47, 0);
assert.equal(res48, null);
// REMOVE_END

// STEP_START ltrim.1
await redis.del('bikes:repairs');

const res49 = await redis.rpush('bikes:repairs', 'bike:1', 'bike:2', 'bike:3', 'bike:4', 'bike:5');
console.log(res49);  // >>> 5

const res50 = await redis.ltrim('bikes:repairs', 0, 2);
console.log(res50);  // >>> OK

const res51 = await redis.lrange('bikes:repairs', 0, -1);
console.log(res51);  // >>> [ 'bike:1', 'bike:2', 'bike:3' ]
// STEP_END

// REMOVE_START
assert.equal(res49, 5);
assert.equal(res50, 'OK');
assert.deepEqual(res51, ['bike:1', 'bike:2', 'bike:3']);
await redis.del('bikes:repairs', 'bikes:finished', 'new_bikes');
redis.disconnect();
// REMOVE_END
