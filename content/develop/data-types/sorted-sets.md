---
aliases:
- /data-types/sorted-sets/
- /manual/data-types/sorted-sets/
- /develop/data-types/sorted-set/
categories:
- docs
- develop
- stack
- oss
- rs
- rc
- oss
- kubernetes
- clients
description: 'Introduction to Redis sorted sets

  '
linkTitle: Sorted sets
title: Redis sorted sets
weight: 100
---

{{< command-group group="sorted-set" title="Sorted set command summary" show_link=true >}}

A Redis sorted set is a collection of unique strings (members) ordered by an associated score.
When more than one string has the same score, the strings are ordered lexicographically.
Some use cases for sorted sets include:

* Leaderboards. For example, you can use sorted sets to easily maintain  ordered lists of the highest scores in a massive online game.
* Rate limiters. In particular, you can use a sorted set to build a sliding-window rate limiter to prevent excessive API requests.

You can think of sorted sets as a mix between a Set and
a Hash. Like sets, sorted sets are composed of unique, non-repeating
string elements, so in some sense a sorted set is a set as well.

However while elements inside sets are not ordered, every element in
a sorted set is associated with a floating point value, called *the score*
(this is why the type is also similar to a hash, since every element
is mapped to a value).

Moreover, elements in a sorted set are *taken in order* (so they are not
ordered on request, order is a peculiarity of the data structure used to
represent sorted sets). They are ordered according to the following rule:

* If B and A are two elements with a different score, then A > B if A.score is > B.score.
* If B and A have exactly the same score, then A > B if the A string is lexicographically greater than the B string. B and A strings can't be equal since sorted sets only have unique elements.

{{< data-type-animation type="sorted-set" >}}

## Examples

Let's start with a simple example, we'll add all our racers and the score they got in the first race:

{{< clients-example set="ss_tutorial" step="zadd" description="Foundational: Add members to a sorted set with their scores (creates new members or updates existing ones)" prereq="true" >}}
> ZADD racer_scores 10 "Norem"
(integer) 1
> ZADD racer_scores 12 "Castilla"
(integer) 1
> ZADD racer_scores 8 "Sam-Bodden" 10 "Royce" 6 "Ford" 14 "Prickett"
(integer) 4
{{< /clients-example >}}


As you can see [`ZADD`](/content/commands/zadd.md) is similar to [`SADD`](/content/commands/sadd.md), but takes one additional argument
(placed before the element to be added) which is the score.
[`ZADD`](/content/commands/zadd.md) is also variadic, so you are free to specify multiple score-value
pairs, as shown in the example above.

With sorted sets it is trivial to return a list of racers sorted by their
score because actually *they are already sorted*.

Implementation note: Sorted sets are implemented via a
dual-ported data structure containing both a skip list and a hash table, so
every time we add an element Redis performs an O(log(N)) operation. That's
good, so when we ask for sorted elements, Redis does not have to do any work at
all, it's already sorted. Note that the [`ZRANGE`](/content/commands/zrange.md) order is low to high, while adding the `REV` argument makes the order high to low:

{{< clients-example set="ss_tutorial" step="zrange" description="Retrieve members in ascending or descending order using ZRANGE and ZRANGE with REV (no sorting needed, already ordered)" buildsUpon="zadd" needs_prereq="true" >}}
> ZRANGE racer_scores 0 -1
1) "Ford"
2) "Sam-Bodden"
3) "Norem"
4) "Royce"
5) "Castilla"
6) "Prickett"
> ZRANGE racer_scores 0 -1 REV
1) "Prickett"
2) "Castilla"
3) "Royce"
4) "Norem"
5) "Sam-Bodden"
6) "Ford"
{{< /clients-example >}}

Note: 0 and -1 means from element index 0 to the last element (-1 works
here just as it does in the case of the [`LRANGE`](/content/commands/lrange.md) command).

It is possible to return scores as well, using the `WITHSCORES` argument:

{{< clients-example set="ss_tutorial" step="zrange_withscores" description="Retrieve members with their scores using WITHSCORES when you need both the member and its associated score value" buildsUpon="zrange" needs_prereq="true" >}}
> ZRANGE racer_scores 0 -1 withscores
 1) "Ford"
 2) "6"
 3) "Sam-Bodden"
 4) "8"
 5) "Norem"
 6) "10"
 7) "Royce"
 8) "10"
 9) "Castilla"
10) "12"
11) "Prickett"
12) "14"
{{< /clients-example >}}

## Operating on ranges

Sorted sets are more powerful than this. They can operate on ranges.
Let's get all the racers with 10 or fewer points. We
use the [`ZRANGE`](/content/commands/zrange.md) command with the `BYSCORE` argument to do it:

{{< clients-example set="ss_tutorial" step="zrangebyscore" description="Query by score range: Retrieve members within a score range using ZRANGE with BYSCORE when you need to filter by numeric values" difficulty="intermediate" buildsUpon="zadd" needs_prereq="true" >}}
> ZRANGE racer_scores -inf 10 BYSCORE
1) "Ford"
2) "Sam-Bodden"
3) "Norem"
4) "Royce"
{{< /clients-example >}}

We asked Redis to return all the elements with a score between negative
infinity and 10 (both extremes are included).

To remove an element we'd simply call [`ZREM`](/content/commands/zrem.md) with the racer's name.
It's also possible to remove ranges of elements. Let's remove racer Castilla along with all
the racers with strictly fewer than 10 points:

{{< clients-example set="ss_tutorial" step="zremrangebyscore" description="Remove members using ZREM for individual elements or ZREMRANGEBYSCORE for score ranges when you need to delete data" difficulty="intermediate" buildsUpon="zadd" needs_prereq="true" >}}
> ZREM racer_scores "Castilla"
(integer) 1
> ZREMRANGEBYSCORE racer_scores -inf 9
(integer) 2
> ZRANGE racer_scores 0 -1
1) "Norem"
2) "Royce"
3) "Prickett"
{{< /clients-example >}}

[`ZREMRANGEBYSCORE`](/content/commands/zremrangebyscore.md) is perhaps not the best command name,
but it can be very useful, and returns the number of removed elements.

Another extremely useful operation defined for sorted set elements
is the get-rank operation. It is possible to ask what is the
position of an element in the set of ordered elements.
The [`ZREVRANK`](/content/commands/zrevrank.md) command is also available in order to get the rank, considering
the elements sorted in a descending way.

{{< clients-example set="ss_tutorial" step="zrank" description="Get member position: Use ZRANK and ZREVRANK to find a member's position in the sorted set (useful for leaderboards)" difficulty="intermediate" buildsUpon="zadd" >}}
# Recreate the three remaining racers so this example runs on its own.
> DEL racer_scores
(integer) 1
> ZADD racer_scores 10 "Norem" 10 "Royce" 14 "Prickett"
(integer) 3
> ZRANK racer_scores "Norem"
(integer) 0
> ZREVRANK racer_scores "Norem"
(integer) 2
{{< /clients-example >}}

## Move members between sorted sets

Starting with Redis 8.12, use [`ZMOVE`](/content/commands/zmove.md) to atomically
move members between sorted sets while preserving their scores:

- `MIN` or `MAX` moves the lowest-scoring or highest-scoring members. Add
  `COUNT count` to move more than one; without it, one member is moved.
- `BYSCORE score-min score-max` moves a score range. Add `COUNT count` to cap
  the batch size; without it, all matching members are moved.

Use [`ZMOVEMEMBER`](/content/commands/zmovemember.md) with a counted
`MEMBERS num-members member [member ...]` block to move named members. You can
place an `NX` or `XX` destination-membership condition before or after that
block. Use [`BZMOVE`](/content/commands/bzmove.md) to wait for lowest-scoring or
highest-scoring members to become available.

For example, a consumer can claim up to 500 bookmarks updated before a cutoff
while writers continue updating the source:

{{< clients-example set="ss_tutorial" step="zmove" lang_filter="Python,Node.js,ioredis,Go,PHP,Java-Sync,C#-Sync (SE.Redis)" description="Move a score range: Use ZMOVE with BYSCORE to atomically claim a batch of members from one sorted set into another when you need to process them without losing concurrent updates" difficulty="intermediate" buildsUpon="zadd" >}}
> DEL bookmarks:{user:42} batch:{user:42}:001
(integer) 0
> ZADD bookmarks:{user:42} 1699990000 page:1 1699995000 page:2 1700000500 page:3
(integer) 3
> ZMOVE bookmarks:{user:42} batch:{user:42}:001 BYSCORE -inf (1700000000 COUNT 500
1) 1) "page:1"
   2) "1699990000"
2) 1) "page:2"
   2) "1699995000"
> ZRANGE bookmarks:{user:42} 0 -1 WITHSCORES
1) "page:3"
2) "1700000500"
> ZRANGE batch:{user:42}:001 0 -1 WITHSCORES
1) "page:1"
2) "1699990000"
3) "page:2"
4) "1699995000"
{{< /clients-example >}}

> [!NOTE]
> The C# example uses `SortedSetMoveByScore` from `StackExchange.Redis` v3.5.0 and later, which `NRedisStack` v1.9.0 and later installs. This method is experimental (diagnostic `SER011`) and might change. It uses `Exclude.Stop` where the command uses `(`.

The `(` makes the cutoff exclusive. Members are selected in ascending score
order, with lexicographical ordering for ties. All three move commands return
an array of member/score pairs, nested even for a single member, or null if
nothing moves. When specified, `COUNT` must be a positive integer.

Give each batch a separate destination key. Process and persist its members,
then delete the batch key after success. A later update to a source member
remains in the source when the batch key is deleted. The move does not provide
acknowledgments, automatic retries, or snapshots of values stored under other
keys; your application must recover unfinished batches.

A moved member's source score overwrites its score if it already exists in the
destination, unless you use a `ZMOVEMEMBER` condition to skip it. Other
destination members are retained. In Redis Open Source Cluster, both keys must
share a hash slot; the shared `{user:42}` hash tag in this example provides
that placement.

## Lexicographical scores

In version Redis 2.8, a new feature was introduced that allows
getting ranges lexicographically, assuming elements in a sorted set are all
inserted with the same identical score (elements are compared with the C
`memcmp` function, so it is guaranteed that there is no collation, and every
Redis instance will reply with the same output).

The main commands to operate with lexicographical ranges are [`ZRANGE`](/content/commands/zrange.md) with the `BYLEX` argument (add `REV` for reverse order),
[`ZREMRANGEBYLEX`](/content/commands/zremrangebylex.md) and [`ZLEXCOUNT`](/content/commands/zlexcount.md).

For example, let's add again our list of famous racers, but this time
using a score of zero for all the elements. We'll see that because of the sorted sets ordering rules, they are already sorted lexicographically. Using [`ZRANGE`](/content/commands/zrange.md) with `BYLEX` we can ask for lexicographical ranges:

{{< clients-example set="ss_tutorial" step="zadd_lex" description="Lexicographical queries: Add members with identical scores and use ZRANGE with BYLEX to query by string range (enables generic indexing)" difficulty="intermediate" buildsUpon="zadd" >}}
> ZADD racer_scores 0 "Norem" 0 "Sam-Bodden" 0 "Royce" 0 "Castilla" 0 "Prickett" 0 "Ford"
(integer) 3
> ZRANGE racer_scores 0 -1
1) "Castilla"
2) "Ford"
3) "Norem"
4) "Prickett"
5) "Royce"
6) "Sam-Bodden"
> ZRANGE racer_scores [A [L BYLEX
1) "Castilla"
2) "Ford"
{{< /clients-example >}}

Ranges can be inclusive or exclusive (depending on the first character),
also string infinite and minus infinite are specified respectively with
the `+` and `-` strings. See the documentation for more information.

This feature is important because it allows us to use sorted sets as a generic
index. For example, if you want to index elements by a 128-bit unsigned
integer argument, all you need to do is to add elements into a sorted
set with the same score (for example 0) but with a 16 byte prefix
consisting of **the 128 bit number in big endian**. Since numbers in big
endian, when ordered lexicographically (in raw bytes order) are actually
ordered numerically as well, you can ask for ranges in the 128 bit space,
and get the element's value discarding the prefix

Updating the score: leaderboards
---

Just a final note about sorted sets before switching to the next topic.
Sorted sets' scores can be updated at any time. Just calling [`ZADD`](/content/commands/zadd.md) against
an element already included in the sorted set will update its score
(and position) with O(log(N)) time complexity.  As such, sorted sets are suitable
when there are tons of updates.

Because of this characteristic a common use case is leaderboards.
The typical application is a Facebook game where you combine the ability to
take users sorted by their high score, plus the get-rank operation, in order
to show the top-N users, and the user rank in the leader board (e.g., "you are
the #4932 best score here").

* There are two ways we can use a sorted set to represent a leaderboard. If we know a racer's new score, we can update it directly via the [`ZADD`](/content/commands/zadd.md) command. However, if we want to add points to an existing score, we can use the [`ZINCRBY`](/content/commands/zincrby.md) command.
{{< clients-example set="ss_tutorial" step="leaderboard" description="Practical pattern: Use ZADD to set scores and ZINCRBY to increment them when you need to update leaderboards with atomic operations" difficulty="intermediate" buildsUpon="zadd" >}}
> ZADD racer_scores 100 "Wood"
(integer) 1
> ZADD racer_scores 100 "Henshaw"
(integer) 1
> ZADD racer_scores 150 "Henshaw"
(integer) 0
> ZINCRBY racer_scores 50 "Wood"
"150"
> ZINCRBY racer_scores 50 "Henshaw"
"200"
{{< /clients-example >}}

You'll see that [`ZADD`](/content/commands/zadd.md) returns 0 when the member already exists (the score is updated), while [`ZINCRBY`](/content/commands/zincrby.md) returns the new score. The score for racer Henshaw went from 100, was changed to 150 with no regard for what score was there before, and then was incremented by 50 to 200.

## Performance

Most sorted set operations are O(log(n)), where _n_ is the number of members.

Exercise some caution when running the [`ZRANGE`](/content/commands/zrange.md) command with large returns values (e.g., in the tens of thousands or more).
This command's time complexity is O(log(n) + m), where _m_ is the number of results returned. 

## Alternatives

Redis sorted sets are sometimes used for indexing other Redis data structures.
If you need to index and query your data, consider the [JSON](/content/develop/data-types/json/_index.md) data type and the [Redis Search](/content/develop/ai/search-and-query/_index.md) features.

## Learn more

* [Redis Sorted Sets Explained](https://www.youtube.com/watch?v=MUKlxdBQZ7g) is an entertaining introduction to sorted sets in Redis.
* [Redis University's RU101](https://university.redis.com/courses/ru101/) explores Redis sorted sets in detail.
