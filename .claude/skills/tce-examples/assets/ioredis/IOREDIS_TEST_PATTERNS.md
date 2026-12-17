# ioredis Test File Patterns

This document describes the conventions used in ioredis documentation test files.

## Purpose

These test files serve dual purposes:
1. **Executable Node.js scripts** - Validate code snippets work correctly
2. **Documentation source** - Code is extracted for redis.io documentation

## File Locations

- **Original tests**: `/path/to/docs/local_examples/client-specific/ioredis/*.js`
- **Sample template**: `sample_test.js` (in this directory)

## Marker Reference

| Marker | Purpose |
|--------|---------|
| `// EXAMPLE: <name>` | Identifies example name (matches docs folder) |
| `// BINDER_ID <id>` | Optional identifier for online code runners |
| `// HIDE_START` / `// HIDE_END` | Code hidden from docs but still executed |
| `// REMOVE_START` / `// REMOVE_END` | Code completely removed from docs |
| `// STEP_START <name>` / `// STEP_END` | Named section for targeted doc inclusion |

## File Structure Template

```javascript
// EXAMPLE: example_name
// BINDER_ID ioredis-example

// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END

// REMOVE_START
await redis.del('mykey');
// REMOVE_END

// STEP_START operation_name
const res = await redis.set('mykey', 'Hello');
console.log(res); // >>> OK

const value = await redis.get('mykey');
console.log(value); // >>> Hello
// STEP_END

// REMOVE_START
assert.equal(res, 'OK');
assert.equal(value, 'Hello');
await redis.del('mykey');
// REMOVE_END

// HIDE_START
redis.disconnect();
// HIDE_END
```

## Key Patterns

### 1. Connection Setup (in HIDE block)
```javascript
// HIDE_START
import assert from 'node:assert';
import { Redis } from 'ioredis';

const redis = new Redis();
// HIDE_END

// Or with options:
const redis = new Redis({
    host: 'localhost',
    port: 6379,
    password: ''
});
```

### 2. Assertions (in REMOVE blocks)
```javascript
// REMOVE_START
assert.equal(res, 'OK');
assert.equal(value, 'Hello');
assert.deepEqual(data, { field1: 'value1', field2: 'value2' });
await redis.del('mykey');
// REMOVE_END
```

### 3. Console Output Comments
```javascript
console.log(res); // >>> OK
console.log(value); // >>> Hello

// Multi-line output:
console.log(JSON.stringify(data, null, 2));
/* >>>
{
  "field1": "value1",
  "field2": "value2"
}
*/
```

### 4. Hash Operations
```javascript
// Single field
await redis.hset('myhash', 'field1', 'value1');

// Multiple fields (object)
await redis.hset('myhash', {
    field2: 'value2',
    field3: 'value3'
});

// Get operations
const value = await redis.hget('myhash', 'field1');
const all = await redis.hgetall('myhash');
```

### 5. Disconnect (in HIDE block)
```javascript
// HIDE_START
redis.disconnect();
// HIDE_END
```

## ioredis vs node-redis API Differences

| Operation | ioredis | node-redis |
|-----------|---------|------------|
| Import | `import { Redis } from 'ioredis'` | `import { createClient } from 'redis'` |
| Create | `new Redis()` | `createClient()` |
| Connect | Auto-connects | `await client.connect()` |
| Methods | lowercase: `hset`, `hget` | camelCase: `hSet`, `hGet` |
| Disconnect | `redis.disconnect()` | `await client.quit()` |

## Traps for data type pages (DOC-7421)

- **Check the typings before you call a method.** ioredis 6.1.0 types most commands, with the
  options as literal tokens: `set(key, value, 'NX')`, `hexpire(key, 60, 'FIELDS', 2, 'a', 'b')`,
  `xread('COUNT', 2, 'STREAMS', key, 0)`. The declarations are in
  `node_modules/ioredis/built/utils/RedisCommander.d.ts` under the harness's `work/ioredis/`.
  A command with no typed method, or a form the overloads don't allow, goes through
  `redis.call('DELEX', ...)`, with a one-line comment saying why. In 6.1.0, `DELEX` is untyped,
  and `BITFIELD` allows one operation per call, so several operations in one atomic command
  need `call()`. Plain JavaScript runs either way, so only the typings catch this.
- **Replies are raw.** `hgetall` returns an object, but `zrange ... WITHSCORES`, `xread`,
  `xrange`, `xinfo` and `brpop` return flat or nested arrays, `zincrby` returns a string, and a
  missing `hmget` field is `null`. Don't copy the `>>>` comments from the node-redis file.
- **Binary values** (`BITOP` results, for example) need `getBuffer()`. `get()` decodes the bytes
  as UTF-8 and corrupts them.
- **Stream IDs are timestamps.** Capture them from the `xadd` results and reuse the variables.
  `XAUTOCLAIM` skips an entry that is still younger than its minimum idle time, so a fast script
  needs a short wait first; put it in a `REMOVE` block, not a `HIDE` block inside the step.
- Variadic arguments are spread, not wrapped in an array: `lpush(key, 'a', 'b')`,
  `pfadd(key, 'a', 'b')`, `bitop('AND', dest, 'A', 'B', 'C')`.

## Setup

```bash
cd examples/ioredis
npm install
```

## Running Tests

```bash
# Run directly
node sample_test.js

# Or use npm script
npm test
```

## package.json

```json
{
  "name": "ioredis-examples",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "test": "node sample_test.js"
  },
  "dependencies": {
    "ioredis": "^5.4.0"
  }
}
```

## See Also

- Sample template: `sample_test.js` (in this directory)
- Landing example: `/path/to/docs/local_examples/client-specific/ioredis/landing.js`
