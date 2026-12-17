# EXAMPLE: hnsw_sq8
# HIDE_START
import redis
from redis.commands.search.field import VectorField
from redis.commands.search.index_definition import IndexDefinition, IndexType

r = redis.Redis(host="localhost", port=6379, db=0, decode_responses=True)
# HIDE_END

# REMOVE_START
try:
    r.ft("sq8_idx").dropindex()
except redis.ResponseError:
    pass
# REMOVE_END

# STEP_START hnsw_sq8
schema = (
    VectorField(
        "embedding",
        "HNSW",
        {
            "TYPE": "FLOAT32",
            "DIM": 4,
            "DISTANCE_METRIC": "COSINE",
            "COMPRESSION": "SQ8",
            "TRAINING_THRESHOLD": 1024,
        },
    ),
)

res1 = r.ft("sq8_idx").create_index(
    schema,
    definition=IndexDefinition(prefix=["sq8:"], index_type=IndexType.HASH),
)
print(res1)
# >>> OK

attrs = r.ft("sq8_idx").info()["attributes"][0]
field = dict(zip(attrs[::2], attrs[1::2]))
print(field["compression"])
# >>> SQ8
print(field["training_threshold"])
# >>> 1024
# STEP_END

# REMOVE_START
assert res1 == "OK"
assert field["compression"] == "SQ8"
assert field["training_threshold"] == 1024
r.ft("sq8_idx").dropindex()
# REMOVE_END
