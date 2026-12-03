# EXAMPLE: cmds_zmove
# HIDE_START
import redis

r = redis.Redis(decode_responses=True)
# HIDE_END

# STEP_START zmove
# REMOVE_START
r.delete("scores:{example}", "moved:{example}")
# REMOVE_END
res1 = r.zadd("scores:{example}", {"one": 1, "two": 2, "three": 3})
print(res1)
# >>> 3

res2 = r.zadd("moved:{example}", {"one": 99, "retained": 100})
print(res2)
# >>> 2

res3 = r.zmove("scores:{example}", "moved:{example}", min=True)
print(res3)
# >>> [['one', 1.0]]

res4 = r.zmove("scores:{example}", "moved:{example}", max=True)
print(res4)
# >>> [['three', 3.0]]

res5 = r.zrange("moved:{example}", 0, -1, withscores=True)
print(res5)
# >>> [('one', 1.0), ('three', 3.0), ('retained', 100.0)]

res6 = r.zrange("scores:{example}", 0, -1, withscores=True)
print(res6)
# >>> [('two', 2.0)]
# REMOVE_START
assert res1 == 3
assert res2 == 2
assert [list(p) for p in res3] == [["one", 1.0]]
assert [list(p) for p in res4] == [["three", 3.0]]
assert res5 == [("one", 1.0), ("three", 3.0), ("retained", 100.0)]
assert res6 == [("two", 2.0)]
r.delete("scores:{example}", "moved:{example}")
# REMOVE_END
# STEP_END

# STEP_START bzmove
# REMOVE_START
r.delete("ready:{example}", "processing:{example}")
# REMOVE_END
res7 = r.zadd("ready:{example}", {"first": 1, "second": 2})
print(res7)
# >>> 2

res8 = r.bzmove("ready:{example}", "processing:{example}", 1, min=True, count=3)
print(res8)
# >>> [['first', 1.0], ['second', 2.0]]
# REMOVE_START
assert res7 == 2
assert [list(p) for p in res8] == [["first", 1.0], ["second", 2.0]]
r.delete("ready:{example}", "processing:{example}")
# REMOVE_END
# STEP_END
