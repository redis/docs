// EXAMPLE: stream_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
await redis.del('race:france', 'race:italy', 'race:usa', 'mystream');
// REMOVE_END

// STEP_START xadd
// Stream entry IDs are timestamps, so the IDs in the comments differ from the
// ones that you get.
const res1 = await redis.xadd(
  'race:france', '*',
  'rider', 'Castilla', 'speed', 30.2, 'position', 1, 'location_id', 1
);
console.log(res1);  // >>> 1692632086370-0
// REMOVE_START
await sleep(5);
// REMOVE_END

const res2 = await redis.xadd(
  'race:france', '*',
  'rider', 'Norem', 'speed', 28.8, 'position', 3, 'location_id', 1
);
console.log(res2);  // >>> 1692632094485-0
// REMOVE_START
await sleep(5);
// REMOVE_END

const res3 = await redis.xadd(
  'race:france', '*',
  'rider', 'Prickett', 'speed', 29.7, 'position', 2, 'location_id', 1
);
console.log(res3);  // >>> 1692632102976-0
// STEP_END

// REMOVE_START
assert.equal(await redis.xlen('race:france'), 3);
// REMOVE_END

// STEP_START xrange
// res1 is the ID that the first XADD returned.
const res4 = await redis.xrange('race:france', res1, '+', 'COUNT', 2);
console.log(res4);
// >>> [
// >>>   [
// >>>     '1692632086370-0',
// >>>     [ 'rider', 'Castilla', 'speed', '30.2', 'position', '1', 'location_id', '1' ]
// >>>   ],
// >>>   [
// >>>     '1692632094485-0',
// >>>     [ 'rider', 'Norem', 'speed', '28.8', 'position', '3', 'location_id', '1' ]
// >>>   ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res4.length, 2);
assert.equal(res4[0][0], res1);
assert.deepEqual(res4[1][1], ['rider', 'Norem', 'speed', '28.8', 'position', '3', 'location_id', '1']);
// REMOVE_END

// STEP_START xread_block
const res5 = await redis.xread('COUNT', 100, 'BLOCK', 300, 'STREAMS', 'race:france', '$');
console.log(res5);  // >>> null
// STEP_END

// REMOVE_START
assert.equal(res5, null);
// REMOVE_END

// STEP_START xadd_2
const res6 = await redis.xadd(
  'race:france', '*',
  'rider', 'Castilla', 'speed', 29.9, 'position', 1, 'location_id', 2
);
console.log(res6);  // >>> 1692632147973-0
// STEP_END

// STEP_START xlen
const res7 = await redis.xlen('race:france');
console.log(res7);  // >>> 4
// STEP_END

// REMOVE_START
assert.equal(res7, 4);
// REMOVE_END

// STEP_START xadd_id
const res8 = await redis.xadd('race:usa', '0-1', 'racer', 'Castilla');
console.log(res8);  // >>> 0-1

const res9 = await redis.xadd('race:usa', '0-2', 'racer', 'Norem');
console.log(res9);  // >>> 0-2
// STEP_END

// REMOVE_START
assert.equal(res8, '0-1');
assert.equal(res9, '0-2');
// REMOVE_END

// STEP_START xadd_bad_id
try {
  await redis.xadd('race:usa', '0-1', 'racer', 'Prickett');
} catch (e) {
  console.log(e.message);
  // >>> ERR The ID specified in XADD is equal or smaller than the target stream top item
}
// STEP_END

// REMOVE_START
await assert.rejects(redis.xadd('race:usa', '0-1', 'racer', 'Prickett'), /equal or smaller/);
// REMOVE_END

// STEP_START xadd_7
const res10 = await redis.xadd('race:usa', '0-*', 'racer', 'Prickett');
console.log(res10);  // >>> 0-3
// STEP_END

// REMOVE_START
assert.equal(res10, '0-3');
// REMOVE_END

// STEP_START xrange_all
const res11 = await redis.xrange('race:france', '-', '+');
console.log(res11);
// >>> [
// >>>   [ '1692632086370-0', [ 'rider', 'Castilla', 'speed', '30.2', 'position', '1', 'location_id', '1' ] ],
// >>>   [ '1692632094485-0', [ 'rider', 'Norem', 'speed', '28.8', 'position', '3', 'location_id', '1' ] ],
// >>>   [ '1692632102976-0', [ 'rider', 'Prickett', 'speed', '29.7', 'position', '2', 'location_id', '1' ] ],
// >>>   [ '1692632147973-0', [ 'rider', 'Castilla', 'speed', '29.9', 'position', '1', 'location_id', '2' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res11.length, 4);
// REMOVE_END

// STEP_START xrange_time
// Millisecond timestamps work as range bounds, without the sequence number.
const startMs = Number(res1.split('-')[0]);
const res12 = await redis.xrange('race:france', startMs - 1, startMs + 1);
console.log(res12);
// >>> [
// >>>   [ '1692632086370-0', [ 'rider', 'Castilla', 'speed', '30.2', 'position', '1', 'location_id', '1' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res12.length, 1);
assert.equal(res12[0][0], res1);
// REMOVE_END

// STEP_START xrange_step_1
const res13 = await redis.xrange('race:france', '-', '+', 'COUNT', 2);
console.log(res13);
// >>> [
// >>>   [ '1692632086370-0', [ 'rider', 'Castilla', 'speed', '30.2', 'position', '1', 'location_id', '1' ] ],
// >>>   [ '1692632094485-0', [ 'rider', 'Norem', 'speed', '28.8', 'position', '3', 'location_id', '1' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res13.length, 2);
// REMOVE_END

// STEP_START xrange_step_2
// res13 holds the first page. Start the next page after its last entry.
const lastId = res13[res13.length - 1][0];
const res14 = await redis.xrange('race:france', `(${lastId}`, '+', 'COUNT', 2);
console.log(res14);
// >>> [
// >>>   [ '1692632102976-0', [ 'rider', 'Prickett', 'speed', '29.7', 'position', '2', 'location_id', '1' ] ],
// >>>   [ '1692632147973-0', [ 'rider', 'Castilla', 'speed', '29.9', 'position', '1', 'location_id', '2' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res14.length, 2);
assert.equal(res14[0][0], res3);
assert.equal(res14[1][0], res6);
// REMOVE_END

// STEP_START xrange_empty
// res6 is the ID of the last entry, so nothing comes after it.
const res15 = await redis.xrange('race:france', `(${res6}`, '+', 'COUNT', 2);
console.log(res15);  // >>> []
// STEP_END

// REMOVE_START
assert.deepEqual(res15, []);
// REMOVE_END

// STEP_START xrevrange
const res16 = await redis.xrevrange('race:france', '+', '-', 'COUNT', 1);
console.log(res16);
// >>> [
// >>>   [ '1692632147973-0', [ 'rider', 'Castilla', 'speed', '29.9', 'position', '1', 'location_id', '2' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res16.length, 1);
assert.equal(res16[0][0], res6);
// REMOVE_END

// STEP_START xread
const res17 = await redis.xread('COUNT', 2, 'STREAMS', 'race:france', 0);
console.log(res17);
// >>> [
// >>>   [
// >>>     'race:france',
// >>>     [
// >>>       [ '1692632086370-0', [ 'rider', 'Castilla', 'speed', '30.2', 'position', '1', 'location_id', '1' ] ],
// >>>       [ '1692632094485-0', [ 'rider', 'Norem', 'speed', '28.8', 'position', '3', 'location_id', '1' ] ]
// >>>     ]
// >>>   ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res17[0][0], 'race:france');
assert.equal(res17[0][1].length, 2);
// REMOVE_END

// STEP_START xgroup_create
const res18 = await redis.xgroup('CREATE', 'race:france', 'france_riders', '$');
console.log(res18);  // >>> OK
// STEP_END

// REMOVE_START
assert.equal(res18, 'OK');
// REMOVE_END

// STEP_START xgroup_create_mkstream
const res19 = await redis.xgroup('CREATE', 'race:italy', 'italy_riders', '$', 'MKSTREAM');
console.log(res19);  // >>> OK
// STEP_END

// REMOVE_START
assert.equal(res19, 'OK');
// REMOVE_END

// STEP_START xgroup_read
await redis.xadd('race:italy', '*', 'rider', 'Castilla');
await redis.xadd('race:italy', '*', 'rider', 'Royce');
await redis.xadd('race:italy', '*', 'rider', 'Sam-Bodden');
await redis.xadd('race:italy', '*', 'rider', 'Prickett');
await redis.xadd('race:italy', '*', 'rider', 'Norem');

const res20 = await redis.xreadgroup(
  'GROUP', 'italy_riders', 'Alice', 'COUNT', 1, 'STREAMS', 'race:italy', '>'
);
console.log(res20);
// >>> [ [ 'race:italy', [ [ '1692632639151-0', [ 'rider', 'Castilla' ] ] ] ] ]
// STEP_END

// REMOVE_START
assert.equal(res20[0][0], 'race:italy');
assert.deepEqual(res20[0][1][0][1], ['rider', 'Castilla']);
// REMOVE_END

// STEP_START xgroup_read_id
const res21 = await redis.xreadgroup(
  'GROUP', 'italy_riders', 'Alice', 'STREAMS', 'race:italy', 0
);
console.log(res21);
// >>> [ [ 'race:italy', [ [ '1692632639151-0', [ 'rider', 'Castilla' ] ] ] ] ]
// STEP_END

// REMOVE_START
assert.deepEqual(res21, res20);
// REMOVE_END

// STEP_START xack
// res20 holds Castilla's entry. Its ID is res20[0][1][0][0].
const res22 = await redis.xack('race:italy', 'italy_riders', res20[0][1][0][0]);
console.log(res22);  // >>> 1

const res23 = await redis.xreadgroup(
  'GROUP', 'italy_riders', 'Alice', 'STREAMS', 'race:italy', 0
);
console.log(res23);  // >>> [ [ 'race:italy', [] ] ]
// STEP_END

// REMOVE_START
assert.equal(res22, 1);
assert.deepEqual(res23, [['race:italy', []]]);
// REMOVE_END

// STEP_START xgroup_read_bob
const res24 = await redis.xreadgroup(
  'GROUP', 'italy_riders', 'Bob', 'COUNT', 2, 'STREAMS', 'race:italy', '>'
);
console.log(res24);
// >>> [
// >>>   [
// >>>     'race:italy',
// >>>     [
// >>>       [ '1692632647899-0', [ 'rider', 'Royce' ] ],
// >>>       [ '1692632662819-0', [ 'rider', 'Sam-Bodden' ] ]
// >>>     ]
// >>>   ]
// >>> ]
// STEP_END

// REMOVE_START
assert.deepEqual(res24[0][1].map((e) => e[1][1]), ['Royce', 'Sam-Bodden']);
// REMOVE_END

// STEP_START xpending
const res25 = await redis.xpending('race:italy', 'italy_riders');
console.log(res25);
// >>> [ 2, '1692632647899-0', '1692632662819-0', [ [ 'Bob', '2' ] ] ]
// STEP_END

// REMOVE_START
assert.equal(res25[0], 2);
assert.deepEqual(res25[3], [['Bob', '2']]);
// REMOVE_END

// STEP_START xpending_plus_minus
const res26 = await redis.xpending('race:italy', 'italy_riders', '-', '+', 10);
console.log(res26);
// >>> [
// >>>   [ '1692632647899-0', 'Bob', 74642, 1 ],
// >>>   [ '1692632662819-0', 'Bob', 74642, 1 ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res26.length, 2);
assert.equal(res26[0][1], 'Bob');
// REMOVE_END

// STEP_START xrange_pending
// res24[0][1][0][0] is the ID of Royce's entry, the first one that Bob read.
const royceId = res24[0][1][0][0];
const res27 = await redis.xrange('race:italy', royceId, royceId);
console.log(res27);  // >>> [ [ '1692632647899-0', [ 'rider', 'Royce' ] ] ]
// STEP_END

// REMOVE_START
assert.deepEqual(res27, [[royceId, ['rider', 'Royce']]]);
// REMOVE_END

// STEP_START xclaim
const res28 = await redis.xclaim('race:italy', 'italy_riders', 'Alice', 1, royceId);
console.log(res28);  // >>> [ [ '1692632647899-0', [ 'rider', 'Royce' ] ] ]
// STEP_END

// REMOVE_START
assert.deepEqual(res28, [[royceId, ['rider', 'Royce']]]);
// REMOVE_END

// REMOVE_START
// An entry is only claimable once it has been idle for the minimum time.
await sleep(20);
// REMOVE_END

// STEP_START xautoclaim
const res29 = await redis.xautoclaim('race:italy', 'italy_riders', 'Alice', 1, '0-0', 'COUNT', 1);
console.log(res29);
// >>> [ '1692632662819-0', [ [ '1692632647899-0', [ 'rider', 'Royce' ] ] ], [] ]
// STEP_END

// REMOVE_START
assert.equal(res29[1].length, 1);
assert.equal(res29[1][0][0], royceId);
// REMOVE_END

// REMOVE_START
await sleep(20);
// REMOVE_END

// STEP_START xautoclaim_cursor
const res30 = await redis.xautoclaim(
  'race:italy', 'italy_riders', 'Lora', 1, `(${royceId}`, 'COUNT', 1
);
console.log(res30);
// >>> [ '0-0', [ [ '1692632662819-0', [ 'rider', 'Sam-Bodden' ] ] ], [] ]
// STEP_END

// REMOVE_START
assert.equal(res30[0], '0-0');
assert.deepEqual(res30[1][0][1], ['rider', 'Sam-Bodden']);
// REMOVE_END

// STEP_START xinfo
const res31 = await redis.xinfo('STREAM', 'race:italy');
console.log(res31);
// >>> [
// >>>   'length', 5,
// >>>   'radix-tree-keys', 1,
// >>>   'radix-tree-nodes', 1,
// >>>   'last-generated-id', '1692632678249-0',
// >>>   'max-deleted-entry-id', '0-0',
// >>>   'entries-added', 5,
// >>>   'recorded-first-entry-id', '1692632639151-0',
// >>>   'idmp-duration', 100,
// >>>   'idmp-maxsize', 100,
// >>>   'pids-tracked', 0,
// >>>   'iids-tracked', 0,
// >>>   'iids-added', 0,
// >>>   'iids-duplicates', 0,
// >>>   'groups', 1,
// >>>   'first-entry', [ '1692632639151-0', [ 'rider', 'Castilla' ] ],
// >>>   'last-entry', [ '1692632678249-0', [ 'rider', 'Norem' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res31[res31.indexOf('length') + 1], 5);
// REMOVE_END

// STEP_START xinfo_groups
const res32 = await redis.xinfo('GROUPS', 'race:italy');
console.log(res32);
// >>> [
// >>>   [
// >>>     'name', 'italy_riders',
// >>>     'consumers', 3,
// >>>     'pending', 2,
// >>>     'last-delivered-id', '1692632662819-0',
// >>>     'entries-read', 3,
// >>>     'lag', 2
// >>>   ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res32[0][res32[0].indexOf('consumers') + 1], 3);
// REMOVE_END

// STEP_START xinfo_consumers
const res33 = await redis.xinfo('CONSUMERS', 'race:italy', 'italy_riders');
console.log(res33);
// >>> [
// >>>   [ 'name', 'Alice', 'pending', 1, 'idle', 177546, 'inactive', 177546 ],
// >>>   [ 'name', 'Bob', 'pending', 0, 'idle', 424686, 'inactive', 424686 ],
// >>>   [ 'name', 'Lora', 'pending', 1, 'idle', 72241, 'inactive', 72241 ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res33.length, 3);
// REMOVE_END

// STEP_START maxlen
await redis.xadd('race:italy', 'MAXLEN', 2, '*', 'rider', 'Jones');
await redis.xadd('race:italy', 'MAXLEN', 2, '*', 'rider', 'Wood');
const res34 = await redis.xadd('race:italy', 'MAXLEN', 2, '*', 'rider', 'Henshaw');
console.log(res34);  // >>> 1692633208557-0

const res35 = await redis.xlen('race:italy');
console.log(res35);  // >>> 2

const res36 = await redis.xrange('race:italy', '-', '+');
console.log(res36);
// >>> [
// >>>   [ '1692633198206-0', [ 'rider', 'Wood' ] ],
// >>>   [ '1692633208557-0', [ 'rider', 'Henshaw' ] ]
// >>> ]
// STEP_END

// REMOVE_START
assert.equal(res35, 2);
assert.deepEqual(res36.map((e) => e[1][1]), ['Wood', 'Henshaw']);
// REMOVE_END

// STEP_START xtrim
const res37 = await redis.xtrim('race:italy', 'MAXLEN', 10);
console.log(res37);  // >>> 0
// STEP_END

// REMOVE_START
assert.equal(res37, 0);
// REMOVE_END

// STEP_START xtrim2
const res38 = await redis.xtrim('mystream', 'MAXLEN', '~', 10);
console.log(res38);  // >>> 0
// STEP_END

// REMOVE_START
assert.equal(res38, 0);
// REMOVE_END

// STEP_START xdel
const res39 = await redis.xrange('race:italy', '-', '+', 'COUNT', 2);
console.log(res39);
// >>> [
// >>>   [ '1692633198206-0', [ 'rider', 'Wood' ] ],
// >>>   [ '1692633208557-0', [ 'rider', 'Henshaw' ] ]
// >>> ]

// res34 is the ID of the Henshaw entry.
const res40 = await redis.xdel('race:italy', res34);
console.log(res40);  // >>> 1

const res41 = await redis.xrange('race:italy', '-', '+', 'COUNT', 2);
console.log(res41);  // >>> [ [ '1692633198206-0', [ 'rider', 'Wood' ] ] ]
// STEP_END

// REMOVE_START
assert.equal(res39.length, 2);
assert.equal(res40, 1);
assert.equal(res41.length, 1);
await redis.del('race:france', 'race:italy', 'race:usa', 'mystream');
redis.disconnect();
// REMOVE_END
