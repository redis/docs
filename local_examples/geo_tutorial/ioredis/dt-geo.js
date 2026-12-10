// EXAMPLE: geo_tutorial
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END
// REMOVE_START
await redis.del('bikes:rentable');
// REMOVE_END

// STEP_START geoadd
const res1 = await redis.geoadd('bikes:rentable', -122.27652, 37.805186, 'station:1');
console.log(res1);  // >>> 1

const res2 = await redis.geoadd('bikes:rentable', -122.2674626, 37.8062344, 'station:2');
console.log(res2);  // >>> 1

const res3 = await redis.geoadd('bikes:rentable', -122.2469854, 37.8104049, 'station:3');
console.log(res3);  // >>> 1
// STEP_END

// REMOVE_START
assert.equal(res1, 1);
assert.equal(res2, 1);
assert.equal(res3, 1);
// REMOVE_END

// STEP_START geosearch
const res4 = await redis.geosearch(
  'bikes:rentable',
  'FROMLONLAT', -122.2612767, 37.7936847,
  'BYRADIUS', 5, 'km',
  'WITHDIST'
);
console.log(res4);
// >>> [
// >>>   [ 'station:1', '1.8523' ],
// >>>   [ 'station:2', '1.4979' ],
// >>>   [ 'station:3', '2.2441' ]
// >>> ]
// STEP_END

// REMOVE_START
assert.deepEqual(res4, [['station:1', '1.8523'], ['station:2', '1.4979'], ['station:3', '2.2441']]);
await redis.del('bikes:rentable');
redis.disconnect();
// REMOVE_END
