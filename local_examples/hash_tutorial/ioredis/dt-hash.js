// EXAMPLE: hash_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bike:1', 'bike:1:stats', 'sensor:sensor1');
// REMOVE_END

// STEP_START set_get_all
const res1 = await redis.hset('bike:1', {
  model: 'Deimos',
  brand: 'Ergonom',
  type: 'Enduro bikes',
  price: 4972
});
console.log(res1);  // >>> 4

const res2 = await redis.hget('bike:1', 'model');
console.log(res2);  // >>> Deimos

const res3 = await redis.hget('bike:1', 'price');
console.log(res3);  // >>> 4972

const res4 = await redis.hgetall('bike:1');
console.log(res4);
// >>> {
// >>>   model: 'Deimos',
// >>>   brand: 'Ergonom',
// >>>   type: 'Enduro bikes',
// >>>   price: '4972'
// >>> }
// STEP_END

// REMOVE_START
assert.equal(res1, 4);
assert.equal(res2, 'Deimos');
assert.equal(res3, '4972');
assert.deepEqual(res4, {
  model: 'Deimos',
  brand: 'Ergonom',
  type: 'Enduro bikes',
  price: '4972'
});
// REMOVE_END

// STEP_START hmget
// Recreate the bike:1 hash so this example runs on its own.
await redis.del('bike:1');
await redis.hset('bike:1', {
  model: 'Deimos',
  brand: 'Ergonom',
  type: 'Enduro bikes',
  price: 4972
});

const res5 = await redis.hmget('bike:1', ['model', 'price', 'no-such-field']);
console.log(res5);  // >>> [ 'Deimos', '4972', null ]
// STEP_END

// REMOVE_START
assert.deepEqual(res5, ['Deimos', '4972', null]);
// REMOVE_END

// STEP_START hincrby
// Recreate the bike:1 hash so this example runs on its own.
await redis.del('bike:1');
await redis.hset('bike:1', {
  model: 'Deimos',
  brand: 'Ergonom',
  type: 'Enduro bikes',
  price: 4972
});

const res6 = await redis.hincrby('bike:1', 'price', 100);
console.log(res6);  // >>> 5072

const res7 = await redis.hincrby('bike:1', 'price', -100);
console.log(res7);  // >>> 4972
// STEP_END

// REMOVE_START
assert.equal(res6, 5072);
assert.equal(res7, 4972);
// REMOVE_END

// STEP_START incrby_get_mget
const res11 = await redis.hincrby('bike:1:stats', 'rides', 1);
console.log(res11);  // >>> 1

const res12 = await redis.hincrby('bike:1:stats', 'rides', 1);
console.log(res12);  // >>> 2

const res13 = await redis.hincrby('bike:1:stats', 'rides', 1);
console.log(res13);  // >>> 3

const res14 = await redis.hincrby('bike:1:stats', 'crashes', 1);
console.log(res14);  // >>> 1

const res15 = await redis.hincrby('bike:1:stats', 'owners', 1);
console.log(res15);  // >>> 1

const res16 = await redis.hget('bike:1:stats', 'rides');
console.log(res16);  // >>> 3

const res17 = await redis.hmget('bike:1:stats', ['owners', 'crashes']);
console.log(res17);  // >>> [ '1', '1' ]
// STEP_END

// REMOVE_START
assert.equal(res11, 1);
assert.equal(res12, 2);
assert.equal(res13, 3);
assert.equal(res14, 1);
assert.equal(res15, 1);
assert.equal(res16, '3');
assert.deepEqual(res17, ['1', '1']);
// REMOVE_END

// STEP_START hexpire
await redis.del('sensor:sensor1');
await redis.hset('sensor:sensor1', { air_quality: 256, battery_level: 89 });

// Set a TTL of 60 seconds on two fields of the hash.
const res18 = await redis.hexpire(
  'sensor:sensor1', 60, 'FIELDS', 2, 'air_quality', 'battery_level'
);
console.log(res18);  // >>> [ 1, 1 ]

// Retrieve the remaining TTL for those fields.
const res19 = await redis.httl(
  'sensor:sensor1', 'FIELDS', 2, 'air_quality', 'battery_level'
);
console.log(res19);  // >>> [ 60, 60 ] (or close to 60)
// STEP_END

// REMOVE_START
assert.deepEqual(res18, [1, 1]);
assert(res19.every(ttl => ttl > 0 && ttl <= 60));
// REMOVE_END

// STEP_START hpexpire
await redis.del('sensor:sensor1');
await redis.hset('sensor:sensor1', { air_quality: 256, battery_level: 89 });

// Set the TTL of the air_quality field in milliseconds.
const res20 = await redis.hpexpire('sensor:sensor1', 60000, 'FIELDS', 1, 'air_quality');
console.log(res20);  // >>> [ 1 ]

// Retrieve the remaining TTL in milliseconds.
const res21 = await redis.hpttl('sensor:sensor1', 'FIELDS', 1, 'air_quality');
console.log(res21);  // >>> [ 59994 ] (your actual value may vary)
// STEP_END

// REMOVE_START
assert.deepEqual(res20, [1]);
assert(res21.every(pttl => pttl > 0 && pttl <= 60000));
// REMOVE_END

// STEP_START hexpireat
await redis.del('sensor:sensor1');
await redis.hset('sensor:sensor1', { air_quality: 256, battery_level: 89 });

// Set the expiration of air_quality to a fixed Unix time (in the year 2100).
const res22 = await redis.hexpireat('sensor:sensor1', 4102444800, 'FIELDS', 1, 'air_quality');
console.log(res22);  // >>> [ 1 ]

// Retrieve the expiration time as a Unix timestamp in seconds.
const res23 = await redis.hexpiretime('sensor:sensor1', 'FIELDS', 1, 'air_quality');
console.log(res23);  // >>> [ 4102444800 ]
// STEP_END

// REMOVE_START
assert.deepEqual(res22, [1]);
assert.deepEqual(res23, [4102444800]);
await redis.del('bike:1', 'bike:1:stats', 'sensor:sensor1');
redis.disconnect();
// REMOVE_END
