// EXAMPLE: home_prob_dts
// HIDE_START
import assert from 'node:assert';
import { createClient } from 'redis';

const client = createClient();
await client.connect().catch(console.error);
// HIDE_END

// REMOVE_START
await client.del(['recorded_users']);
// REMOVE_END

// STEP_START bloom
const res1 = await client.bf.mAdd(
    "recorded_users",
    ["andy", "cameron", "david", "michelle"]
);
console.log(res1);  // >>> [true, true, true, true]

const res2 = await client.bf.exists("recorded_users", "cameron");
console.log(res2);  // >>> true

const res3 = await client.bf.exists("recorded_users", "kaitlyn");
console.log(res3);  // >>> false
// STEP_END

// REMOVE_START
assert.deepEqual(res1, [true, true, true, true]);
assert.equal(res2, true);
assert.equal(res3, false);
await client.del(['recorded_users']);
// REMOVE_END

// REMOVE_START
await client.del(['other_users']);
// REMOVE_END

// STEP_START cuckoo
const res4 = await client.cf.add("other_users", "paolo");
console.log(res4);  // >>> true

const res5 = await client.cf.add("other_users", "kaitlyn");
console.log(res5);  // >>> true

const res6 = await client.cf.add("other_users", "rachel");
console.log(res6);  // >>> true

const res7 = await client.cf.exists("other_users", "paolo");
const res7a = await client.cf.exists("other_users", "kaitlyn");
const res7b = await client.cf.exists("other_users", "rachel");
const res7c = await client.cf.exists("other_users", "andy");
console.log([res7, res7a, res7b, res7c]);  // >>> [true, true, true, false]

const res8 = await client.cf.del("other_users", "paolo");
console.log(res8);  // >>> true

const res9 = await client.cf.exists("other_users", "paolo");
console.log(res9);  // >>> false
// STEP_END

// REMOVE_START
assert.deepEqual([res7, res7a, res7b, res7c], [true, true, true, false]);
assert.equal(res8, true);
assert.equal(res9, false);
await client.del(['other_users']);
// REMOVE_END

// REMOVE_START
await client.del(['group:1', 'group:2', 'both_groups']);
// REMOVE_END

// STEP_START hyperloglog
const res10 = await client.pfAdd("group:1", ["andy", "cameron", "david"]);
console.log(res10);  // >>> 1

const res11 = await client.pfCount("group:1");
console.log(res11);  // >>> 3

const res12 = await client.pfAdd("group:2", ["kaitlyn", "michelle", "paolo", "rachel"]);
console.log(res12);  // >>> 1

const res13 = await client.pfCount("group:2");
console.log(res13);  // >>> 4

const res14 = await client.pfMerge("both_groups", ["group:1", "group:2"]);
console.log(res14);  // >>> OK

const res15 = await client.pfCount("both_groups");
console.log(res15);  // >>> 7
// STEP_END

// REMOVE_START
assert.equal(res10, 1);
assert.equal(res11, 3);
assert.equal(res12, 1);
assert.equal(res13, 4);
assert.equal(res14, 'OK');
assert.equal(res15, 7);
await client.del(['group:1', 'group:2', 'both_groups']);
// REMOVE_END

// REMOVE_START
await client.del(['items_sold']);
// REMOVE_END

// STEP_START cms
// Specify that you want to keep the counts within 0.01
// (1%) of the true value with a 0.005 (0.5%) chance
// of going outside this limit.
const res16 = await client.cms.initByProb("items_sold", 0.01, 0.005);
console.log(res16);  // >>> OK

// The parameters for `incrBy()` are passed as an array of objects
// each containing an `item` and `incrementBy` property.
const res17 = await client.cms.incrBy(
    "items_sold",
    [
        { item: "bread", incrementBy: 300},
        { item: "tea", incrementBy: 200},
        { item: "coffee", incrementBy: 200},
        { item: "beer", incrementBy: 100}
    ]
);
console.log(res17);  // >>> [300, 200, 200, 100]

const res18 = await client.cms.incrBy(
    "items_sold",    
    [
        { item: "bread", incrementBy: 100},
        { item: "coffee", incrementBy: 150}
    ]
);
console.log(res18);  // >>> [400, 350]

const res19 = await client.cms.query(
    "items_sold",
    ["bread", "tea", "coffee", "beer"]
);
console.log(res19);  // >>> [400, 200, 350, 100]
// STEP_END

// REMOVE_START
assert.deepEqual(res17, [300, 200, 200, 100]);
assert.deepEqual(res18, [400, 350]);
assert.deepEqual(res19, [400, 200, 350, 100]);
await client.del(['items_sold']);
// REMOVE_END

// REMOVE_START
await client.del(['male_heights', 'female_heights', 'all_heights']);
// REMOVE_END

// STEP_START tdigest
const res20 = await client.tDigest.create("male_heights");
console.log(res20);  // >>> OK

const res21 = await client.tDigest.add(
    "male_heights",
    [175.5, 181, 160.8, 152, 177, 196, 164]
);
console.log(res21);  // >>> OK

const res22 = await client.tDigest.min("male_heights");
console.log(res22);  // >>> 152

const res23 = await client.tDigest.max("male_heights");
console.log(res23);  // >>> 196

const res24 = await client.tDigest.quantile("male_heights", [0.75]);
console.log(res24);  // >>> [181]

// Note that the CDF value for 181 is not exactly
// 0.75. Both values are estimates.
const res25 = await client.tDigest.cdf("male_heights", [181]);
console.log(res25);  // >>> [0.7857142857142857]

const res26 = await client.tDigest.create("female_heights");
console.log(res26);  // >>> OK

const res27 = await client.tDigest.add(
    "female_heights",
    [155.5, 161, 168.5, 170, 157.5, 163, 171]
);
console.log(res27);  // >>> OK

const res28 = await client.tDigest.quantile("female_heights", [0.75]);
console.log(res28);  // >>> [170]

const res29 = await client.tDigest.merge(
    "all_heights", ["male_heights", "female_heights"]
);
console.log(res29);  // >>> OK

const res30 = await client.tDigest.quantile("all_heights", [0.75]);
console.log(res30);  // >>> [175.5]
// STEP_END

// REMOVE_START
assert.equal(res22, 152);
assert.equal(res23, 196);
assert.deepEqual(res24, [181]);
assert.deepEqual(res30, [175.5]);
await client.del(['male_heights', 'female_heights', 'all_heights']);
// REMOVE_END

// REMOVE_START
await client.del(['top_3_songs']);
// REMOVE_END

// STEP_START topk
// The `reserve()` method creates the Top-K object with
// the given key. The parameters are the number of items
// in the ranking and values for `width`, `depth`, and
// `decay`, described in the Top-K reference page.
const res31 = await client.topK.reserve(
    "top_3_songs", 3,
    { width: 7, depth: 8, decay: 0.9 }
);
console.log(res31);  // >>> OK

// The parameters for `incrBy()` are passed as an array of objects
// each containing an `item` and `incrementBy` property.
const res32 = await client.topK.incrBy(
    "top_3_songs",
    [
        { item: "Starfish Trooper", incrementBy: 3000},
        { item: "Only one more time", incrementBy: 1850},
        { item: "Rock me, Handel", incrementBy: 1325},
        { item: "How will anyone know?", incrementBy: 3890},
        { item: "Average lover", incrementBy: 4098},
        { item: "Road to everywhere", incrementBy: 770}
    ]
);
console.log(res32);
// >>> [null, null, null, 'Rock me, Handel', 'Only one more time', null]

const res33 = await client.topK.list("top_3_songs");
console.log(res33);
// >>> ['Average lover', 'How will anyone know?', 'Starfish Trooper']

const res34 = await client.topK.query(
    "top_3_songs", ["Starfish Trooper", "Road to everywhere"]
);
console.log(res34);  // >>> [true, false]
// STEP_END

// REMOVE_START
assert.deepEqual(res33, ['Average lover', 'How will anyone know?', 'Starfish Trooper']);
assert.deepEqual(res34, [true, false]);
await client.del(['top_3_songs']);
// REMOVE_END

// HIDE_START
await client.close();
// HIDE_END
