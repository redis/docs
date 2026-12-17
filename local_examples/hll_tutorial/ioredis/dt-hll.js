// EXAMPLE: hll_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bikes', 'commuter_bikes', 'all_bikes');
// REMOVE_END

// STEP_START pfadd
const res1 = await redis.pfadd('bikes', 'Hyperion', 'Deimos', 'Phoebe', 'Quaoar');
console.log(res1);  // >>> 1

const res2 = await redis.pfcount('bikes');
console.log(res2);  // >>> 4

const res3 = await redis.pfadd('commuter_bikes', 'Salacia', 'Mimas', 'Quaoar');
console.log(res3);  // >>> 1

const res4 = await redis.pfmerge('all_bikes', 'bikes', 'commuter_bikes');
console.log(res4);  // >>> OK

const res5 = await redis.pfcount('all_bikes');
console.log(res5);  // >>> 6
// STEP_END

// REMOVE_START
assert.equal(res1, 1);
assert.equal(res2, 4);
assert.equal(res3, 1);
assert.equal(res4, 'OK');
assert.equal(res5, 6);
await redis.del('bikes', 'commuter_bikes', 'all_bikes');
redis.disconnect();
// REMOVE_END
