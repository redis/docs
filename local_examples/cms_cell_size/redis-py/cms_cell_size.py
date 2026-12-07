# EXAMPLE: cms_cell_size
# HIDE_START
import redis

r = redis.Redis(host="localhost", port=6379, db=0, decode_responses=True)
# HIDE_END

# REMOVE_START
r.delete("items")
# REMOVE_END

# STEP_START cms_cell_size
res1 = r.cms().initbydim("items", 2000, 5, 1)
print(res1)
# >>> True

info = r.cms().info("items")
print(info.cell_size)
# >>> 1

res2 = r.cms().incrby("items", ["bike:1"], [5])
print(res2)
# >>> [5]

# A negative increment lowers the count.
res3 = r.cms().incrby("items", ["bike:1"], [-3])
print(res3)
# >>> [2]
# STEP_END

# REMOVE_START
assert res1 is True
assert info.cell_size == 1
assert res2 == [5]
assert res3 == [2]
r.delete("items")
# REMOVE_END
