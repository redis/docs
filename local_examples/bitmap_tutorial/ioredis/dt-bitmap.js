// EXAMPLE: bitmap_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('pings:2024-01-01-00:00', 'A', 'B', 'C', 'R', 'members');
// REMOVE_END

// STEP_START ping
const res1 = await redis.setbit('pings:2024-01-01-00:00', 123, 1);
console.log(res1);  // >>> 0

const res2 = await redis.getbit('pings:2024-01-01-00:00', 123);
console.log(res2);  // >>> 1

const res3 = await redis.getbit('pings:2024-01-01-00:00', 456);
console.log(res3);  // >>> 0
// STEP_END

// REMOVE_START
assert.equal(res1, 0);
assert.equal(res2, 1);
assert.equal(res3, 0);
// REMOVE_END

// HIDE_START
await redis.setbit('pings:2024-01-01-00:00', 123, 1);
// HIDE_END

// STEP_START bitcount
const res4 = await redis.bitcount('pings:2024-01-01-00:00');
console.log(res4);  // >>> 1
// STEP_END

// REMOVE_START
assert.equal(res4, 1);
// REMOVE_END

// STEP_START bitop_setup
await redis.setbit('A', 0, 1);
await redis.setbit('A', 1, 1);
await redis.setbit('A', 3, 1);
await redis.setbit('A', 4, 1);

// getBuffer() returns the raw bytes, which aren't valid UTF-8 strings.
const res5 = await redis.getBuffer('A');
console.log(res5[0].toString(2).padStart(8, '0'));
// >>> 11011000

await redis.setbit('B', 3, 1);
await redis.setbit('B', 4, 1);
await redis.setbit('B', 7, 1);

const res6 = await redis.getBuffer('B');
console.log(res6[0].toString(2).padStart(8, '0'));
// >>> 00011001

await redis.setbit('C', 1, 1);
await redis.setbit('C', 2, 1);
await redis.setbit('C', 4, 1);
await redis.setbit('C', 5, 1);

const res7 = await redis.getBuffer('C');
console.log(res7[0].toString(2).padStart(8, '0'));
// >>> 01101100
// STEP_END

// REMOVE_START
assert.equal(res5[0], 0b11011000);
assert.equal(res6[0], 0b00011001);
assert.equal(res7[0], 0b01101100);
// REMOVE_END

// STEP_START bitop_and
await redis.bitop('AND', 'R', 'A', 'B', 'C');
const res8 = await redis.getBuffer('R');
console.log(res8[0].toString(2).padStart(8, '0'));
// >>> 00001000
// STEP_END

// REMOVE_START
assert.equal(res8[0], 0b00001000);
// REMOVE_END

// STEP_START bitop_or
await redis.bitop('OR', 'R', 'A', 'B', 'C');
const res9 = await redis.getBuffer('R');
console.log(res9[0].toString(2).padStart(8, '0'));
// >>> 11111101
// STEP_END

// REMOVE_START
assert.equal(res9[0], 0b11111101);
// REMOVE_END

// STEP_START bitop_xor
await redis.bitop('XOR', 'R', 'A', 'B');
const res10 = await redis.getBuffer('R');
console.log(res10[0].toString(2).padStart(8, '0'));
// >>> 11000001
// STEP_END

// REMOVE_START
assert.equal(res10[0], 0b11000001);
// REMOVE_END

// STEP_START bitop_not
await redis.bitop('NOT', 'R', 'A');
const res11 = await redis.getBuffer('R');
console.log(res11[0].toString(2).padStart(8, '0'));
// >>> 00100111
// STEP_END

// REMOVE_START
assert.equal(res11[0], 0b00100111);
// REMOVE_END

// STEP_START bitop_diff
await redis.bitop('DIFF', 'R', 'A', 'B', 'C');
const res12 = await redis.getBuffer('R');
console.log(res12[0].toString(2).padStart(8, '0'));
// >>> 10000000
// STEP_END

// REMOVE_START
assert.equal(res12[0], 0b10000000);
// REMOVE_END

// STEP_START bitop_diff1
await redis.bitop('DIFF1', 'R', 'A', 'B', 'C');
const res13 = await redis.getBuffer('R');
console.log(res13[0].toString(2).padStart(8, '0'));
// >>> 00100101
// STEP_END

// REMOVE_START
assert.equal(res13[0], 0b00100101);
// REMOVE_END

// STEP_START bitop_andor
await redis.bitop('ANDOR', 'R', 'A', 'B', 'C');
const res14 = await redis.getBuffer('R');
console.log(res14[0].toString(2).padStart(8, '0'));
// >>> 01011000
// STEP_END

// REMOVE_START
assert.equal(res14[0], 0b01011000);
// REMOVE_END

// STEP_START bitop_one
await redis.bitop('ONE', 'R', 'A', 'B', 'C');
const res15 = await redis.getBuffer('R');
console.log(res15[0].toString(2).padStart(8, '0'));
// >>> 10100101
// STEP_END

// REMOVE_START
assert.equal(res15[0], 0b10100101);
// REMOVE_END

// STEP_START bitrangeintarray
await redis.config('SET', 'bitmap-default-roaring', 'yes');

for (const offset of [1, 7, 9, 30]) {
  await redis.setbit('members', offset, 1);
}

const res16 = await redis.bitrangeintarray('members', 0, -1);
console.log(res16);  // >>> [ 1, 7, 9, 30 ]

const res17 = await redis.bitrangeintarray('members', 28, 31, 'BIT', 'ZEROS');
console.log(res17);  // >>> [ 28, 29, 31 ]

const res18 = await redis.bitrangeintarray('members', 0, -1, 'BIT', 'LIMIT', 2);
console.log(res18);  // >>> [ 1, 7 ]

const res19 = await redis.bitrangeintarray('members', 8, -1, 'BIT', 'LIMIT', 2);
console.log(res19);  // >>> [ 9, 30 ]

const res20 = await redis.bitrangeintarray('members', 0, -1, 'BYTE', 'LIMIT', 1);
console.log(res20);  // >>> [ 1, 7 ]

const res21 = await redis.bitrangeintarray('members', 1, -1, 'BYTE', 'LIMIT', 1);
console.log(res21);  // >>> [ 9 ]
// STEP_END

// REMOVE_START
assert.deepEqual(res16, [1, 7, 9, 30]);
assert.deepEqual(res17, [28, 29, 31]);
assert.deepEqual(res18, [1, 7]);
assert.deepEqual(res19, [9, 30]);
assert.deepEqual(res20, [1, 7]);
assert.deepEqual(res21, [9]);
await redis.del('pings:2024-01-01-00:00', 'A', 'B', 'C', 'R', 'members');
await redis.config('SET', 'bitmap-default-roaring', 'no');
redis.disconnect();
// REMOVE_END
