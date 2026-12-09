// EXAMPLE: set_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bike:1', 'bike:2', 'bike:3', 'total_crashes');
// REMOVE_END

// STEP_START set_get
const res1 = await redis.set('bike:1', 'Deimos');
console.log(res1);  // >>> OK

const res2 = await redis.get('bike:1');
console.log(res2);  // >>> Deimos
// STEP_END

// REMOVE_START
assert.equal(res1, 'OK');
assert.equal(res2, 'Deimos');
// REMOVE_END

// STEP_START setnx_xx
// Recreate the bike:1 key so this example runs on its own.
await redis.set('bike:1', 'Deimos');

const res3 = await redis.set('bike:1', 'bike', 'NX');
console.log(res3);  // >>> null

const res4 = await redis.set('bike:1', 'bike', 'XX');
console.log(res4);  // >>> OK
// STEP_END

// REMOVE_START
assert.equal(res3, null);
assert.equal(res4, 'OK');
// REMOVE_END

// STEP_START cas_cad
await redis.set('bike:1', 'Deimos');

const res9 = await redis.set('bike:1', 'Ares', 'IFEQ', 'Deimos');
console.log(res9);  // >>> OK

const res10 = await redis.set('bike:1', 'Zeus', 'IFEQ', 'Deimos');
console.log(res10);  // >>> null
console.log(await redis.get('bike:1'));  // >>> Ares

// ioredis has no typed DELEX method, so send the command with call().
const res11 = await redis.call('DELEX', 'bike:1', 'IFEQ', 'Deimos');
console.log(res11);  // >>> 0

const res12 = await redis.call('DELEX', 'bike:1', 'IFEQ', 'Ares');
console.log(res12);  // >>> 1
// STEP_END

// REMOVE_START
assert.equal(res9, 'OK');
assert.equal(res10, null);
assert.equal(res11, 0);
assert.equal(res12, 1);
// REMOVE_END

// STEP_START mset
const res5 = await redis.mset({
  'bike:1': 'Deimos',
  'bike:2': 'Ares',
  'bike:3': 'Vanth'
});
console.log(res5);  // >>> OK

const res6 = await redis.mget(['bike:1', 'bike:2', 'bike:3']);
console.log(res6);  // >>> [ 'Deimos', 'Ares', 'Vanth' ]
// STEP_END

// REMOVE_START
assert.equal(res5, 'OK');
assert.deepEqual(res6, ['Deimos', 'Ares', 'Vanth']);
// REMOVE_END

// STEP_START incr
await redis.set('total_crashes', 0);

const res7 = await redis.incr('total_crashes');
console.log(res7);  // >>> 1

const res8 = await redis.incrby('total_crashes', 10);
console.log(res8);  // >>> 11
// STEP_END

// REMOVE_START
assert.equal(res7, 1);
assert.equal(res8, 11);
await redis.del('bike:1', 'bike:2', 'bike:3', 'total_crashes');
redis.disconnect();
// REMOVE_END
