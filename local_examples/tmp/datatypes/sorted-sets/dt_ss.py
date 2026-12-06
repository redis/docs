# EXAMPLE: ss_tutorial
# BINDER_ID python-dt-sorted-set
# HIDE_START
"""
Code samples for Sorted set doc pages:
    https://redis.io/docs/latest/develop/data-types/sorted-sets/
"""

import redis

r = redis.Redis(decode_responses=True)
# HIDE_END

# REMOVE_START
r.delete("racer_scores")
# REMOVE_END

# STEP_START zadd
res1 = r.zadd("racer_scores", {"Norem": 10})
print(res1)  # >>> 1

res2 = r.zadd("racer_scores", {"Castilla": 12})
print(res2)  # >>> 1

res3 = r.zadd(
    "racer_scores",
    {"Sam-Bodden": 8, "Royce": 10, "Ford": 6, "Prickett": 14, "Castilla": 12},
)
print(res3)  # >>> 4
# STEP_END

# REMOVE_START
assert r.zcard("racer_scores") == 6
# REMOVE_END

# STEP_START zrange
res4 = r.zrange("racer_scores", 0, -1)
print(res4)  # >>> ['Ford', 'Sam-Bodden', 'Norem', 'Royce', 'Castilla', 'Prickett']

res5 = r.zrevrange("racer_scores", 0, -1)
print(res5)  # >>> ['Prickett', 'Castilla', 'Royce', 'Norem', 'Sam-Bodden', 'Ford']
# STEP_END

# STEP_START zrange_withscores
res6 = r.zrange("racer_scores", 0, -1, withscores=True)
print(
    res6
)
# >>> [
#       ('Ford', 6.0), ('Sam-Bodden', 8.0), ('Norem', 10.0), ('Royce', 10.0),
#       ('Castilla', 12.0), ('Prickett', 14.0)
# ]
# STEP_END

# STEP_START zrangebyscore
res7 = r.zrange("racer_scores", "-inf", 10, byscore=True)
print(res7)  # >>> ['Ford', 'Sam-Bodden', 'Norem', 'Royce']
# STEP_END

# STEP_START zremrangebyscore
res8 = r.zrem("racer_scores", "Castilla")
print(res8)  # >>> 1

res9 = r.zremrangebyscore("racer_scores", "-inf", 9)
print(res9)  # >>> 2

res10 = r.zrange("racer_scores", 0, -1)
print(res10)  # >>> ['Norem', 'Royce', 'Prickett']
# STEP_END

# REMOVE_START
assert r.zcard("racer_scores") == 3
# REMOVE_END

# STEP_START zrank
# Recreate the three remaining racers so this example runs on its own.
r.delete("racer_scores")
r.zadd(
    "racer_scores",
    {"Norem": 10, "Royce": 10, "Prickett": 14},
)

res11 = r.zrank("racer_scores", "Norem")
print(res11)  # >>> 0

res12 = r.zrevrank("racer_scores", "Norem")
print(res12)  # >>> 2
# STEP_END

# STEP_START zadd_lex
res13 = r.zadd(
    "racer_scores",
    {
        "Norem": 0,
        "Sam-Bodden": 0,
        "Royce": 0,
        "Ford": 0,
        "Prickett": 0,
        "Castilla": 0,
    },
)
print(res13)  # >>> 3

res14 = r.zrange("racer_scores", 0, -1)
print(res14)  # >>> ['Castilla', 'Ford', 'Norem', 'Prickett', 'Royce', 'Sam-Bodden']

res15 = r.zrange("racer_scores", "[A", "[L", bylex=True)
print(res15)  # >>> ['Castilla', 'Ford']
# STEP_END

# STEP_START leaderboard
res16 = r.zadd("racer_scores", {"Wood": 100})
print(res16)  # >>> 1

res17 = r.zadd("racer_scores", {"Henshaw": 100})
print(res17)  # >>> 1

res18 = r.zadd("racer_scores", {"Henshaw": 150})
print(res18)  # >>> 0

res19 = r.zincrby("racer_scores", 50, "Wood")
print(res19)  # >>> 150.0

res20 = r.zincrby("racer_scores", 50, "Henshaw")
print(res20)  # >>> 200.0
# STEP_END

# STEP_START zmove
r.delete("bookmarks:{user:42}", "batch:{user:42}:001")

res21 = r.zadd(
    "bookmarks:{user:42}",
    {"page:1": 1699990000, "page:2": 1699995000, "page:3": 1700000500},
)
print(res21)  # >>> 3

res22 = r.zmove(
    "bookmarks:{user:42}",
    "batch:{user:42}:001",
    byscore=("-inf", "(1700000000"),
    count=500,
)
print(res22)  # >>> [['page:1', 1699990000.0], ['page:2', 1699995000.0]]

res23 = r.zrange("bookmarks:{user:42}", 0, -1, withscores=True)
print(res23)  # >>> [('page:3', 1700000500.0)]

res24 = r.zrange("batch:{user:42}:001", 0, -1, withscores=True)
print(res24)  # >>> [('page:1', 1699990000.0), ('page:2', 1699995000.0)]
# STEP_END

# REMOVE_START
assert res21 == 3
assert [list(p) for p in res22] == [["page:1", 1699990000.0], ["page:2", 1699995000.0]]
assert res23 == [("page:3", 1700000500.0)]
assert res24 == [("page:1", 1699990000.0), ("page:2", 1699995000.0)]
r.delete("bookmarks:{user:42}", "batch:{user:42}:001")
# REMOVE_END
