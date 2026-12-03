// EXAMPLE: cms_cell_size
// HIDE_START
import assert from 'node:assert';
import { createClient } from 'redis';

const client = createClient();
await client.connect().catch(console.error);
// HIDE_END

// REMOVE_START
await client.del('items');
// REMOVE_END

// STEP_START cms_cell_size
const res1 = await client.cms.initByDim('items', 2000, 5, { CELL_SIZE: 1 });
console.log(res1); // >>> OK

const info = await client.cms.info('items');
console.log(info.cell_size); // >>> 1

const res2 = await client.cms.incrBy('items', [{ item: 'bike:1', incrementBy: 5 }]);
console.log(res2); // >>> [5]

// A negative increment lowers the count.
const res3 = await client.cms.incrBy('items', [{ item: 'bike:1', incrementBy: -3 }]);
console.log(res3); // >>> [2]
// STEP_END

// REMOVE_START
assert.equal(res1, 'OK');
assert.equal(info.cell_size, 1);
assert.deepEqual(res2, [5]);
assert.deepEqual(res3, [2]);
await client.del('items');
// REMOVE_END

// HIDE_START
await client.close();
// HIDE_END
