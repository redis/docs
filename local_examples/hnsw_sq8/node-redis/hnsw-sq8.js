// EXAMPLE: hnsw_sq8
// HIDE_START
import assert from 'node:assert';
import {
    createClient,
    SCHEMA_FIELD_TYPE,
    SCHEMA_VECTOR_FIELD_ALGORITHM
} from 'redis';

const client = createClient();
await client.connect().catch(console.error);
// HIDE_END

// REMOVE_START
try {
    await client.ft.dropIndex('sq8_idx');
} catch (e) {
    // The index doesn't exist yet.
}
// REMOVE_END

// STEP_START hnsw_sq8
const res1 = await client.ft.create('sq8_idx', {
    'embedding': {
        type: SCHEMA_FIELD_TYPE.VECTOR,
        ALGORITHM: SCHEMA_VECTOR_FIELD_ALGORITHM.HNSW,
        TYPE: 'FLOAT32',
        DIM: 4,
        DISTANCE_METRIC: 'COSINE',
        COMPRESSION: 'SQ8',
        TRAINING_THRESHOLD: 1024
    }
}, {
    ON: 'HASH',
    PREFIX: 'sq8:'
});
console.log(res1); // >>> OK

const info = await client.ft.info('sq8_idx');
console.log(info.attributes[0].compression); // >>> SQ8
console.log(info.attributes[0].training_threshold); // >>> 1024
// STEP_END

// REMOVE_START
assert.equal(res1, 'OK');
assert.equal(info.attributes[0].compression, 'SQ8');
assert.equal(String(info.attributes[0].training_threshold), '1024');
await client.ft.dropIndex('sq8_idx');
// REMOVE_END

// HIDE_START
await client.close();
// HIDE_END
