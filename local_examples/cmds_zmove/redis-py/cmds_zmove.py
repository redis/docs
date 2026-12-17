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

# STEP_START zmove_byscore
# REMOVE_START
r.delete("bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002")
# REMOVE_END
res9 = r.zadd(
    "bookmarks:{user:42}",
    {"bookmark:a": 1699999998, "bookmark:b": 1699999999, "bookmark:c": 1700000000},
)
print(res9)
# >>> 3

res10 = r.zmove(
    "bookmarks:{user:42}",
    "batch:{user:42}:001",
    byscore=("-inf", "(1700000000"),
    count=500,
)
print(res10)
# >>> [['bookmark:a', 1699999998.0], ['bookmark:b', 1699999999.0]]

res11 = r.zrange("bookmarks:{user:42}", 0, -1, withscores=True)
print(res11)
# >>> [('bookmark:c', 1700000000.0)]

res12 = r.zmove(
    "bookmarks:{user:42}",
    "batch:{user:42}:002",
    byscore=("-inf", "(1700000000"),
    count=500,
)
print(res12)
# >>> None
# REMOVE_START
assert res9 == 3
assert [list(p) for p in res10] == [["bookmark:a", 1699999998.0], ["bookmark:b", 1699999999.0]]
assert res11 == [("bookmark:c", 1700000000.0)]
assert res12 is None
r.delete("bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002")
# REMOVE_END
# STEP_END

# STEP_START zmovemember
# REMOVE_START
r.delete("source:{example}", "destination:{example}")
# REMOVE_END
res13 = r.zadd("source:{example}", {"one": 1, "two": 2})
print(res13)
# >>> 2

res14 = r.zadd("destination:{example}", {"two": 99, "retained": 100})
print(res14)
# >>> 2

res15 = r.zmovemember("source:{example}", "destination:{example}", ["missing", "two", "two"])
print(res15)
# >>> [['two', 2.0]]

res16 = r.zrange("source:{example}", 0, -1, withscores=True)
print(res16)
# >>> [('one', 1.0)]

res17 = r.zrange("destination:{example}", 0, -1, withscores=True)
print(res17)
# >>> [('two', 2.0), ('retained', 100.0)]
# REMOVE_START
assert res13 == 2
assert res14 == 2
assert [list(p) for p in res15] == [["two", 2.0]]
assert res16 == [("one", 1.0)]
assert res17 == [("two", 2.0), ("retained", 100.0)]
r.delete("source:{example}", "destination:{example}")
# REMOVE_END
# STEP_END

# STEP_START zmovemember_cond
# REMOVE_START
r.delete("source:{conditional}", "destination:{conditional}")
# REMOVE_END
res18 = r.zadd("source:{conditional}", {"existing": 1, "new": 2})
print(res18)
# >>> 2

res19 = r.zadd("destination:{conditional}", {"existing": 99})
print(res19)
# >>> 1

res20 = r.zmovemember(
    "source:{conditional}", "destination:{conditional}", ["existing", "new"], nx=True
)
print(res20)
# >>> [['new', 2.0]]

res21 = r.zscore("source:{conditional}", "existing")
print(res21)
# >>> 1.0

res22 = r.zmovemember(
    "source:{conditional}", "destination:{conditional}", ["existing"], xx=True
)
print(res22)
# >>> [['existing', 1.0]]

res23 = r.zrange("destination:{conditional}", 0, -1, withscores=True)
print(res23)
# >>> [('existing', 1.0), ('new', 2.0)]
# REMOVE_START
assert res18 == 2
assert res19 == 1
assert [list(p) for p in res20] == [["new", 2.0]]
assert res21 == 1.0
assert [list(p) for p in res22] == [["existing", 1.0]]
assert res23 == [("existing", 1.0), ("new", 2.0)]
r.delete("source:{conditional}", "destination:{conditional}")
# REMOVE_END
# STEP_END
