// EXAMPLE: cmds_zmove
// HIDE_START
package example_commands_test

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

// HIDE_END

func ExampleClient_zmove() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "scores:{example}", "moved:{example}")
	// REMOVE_END

	// STEP_START zmove
	res1, err := rdb.ZAdd(ctx, "scores:{example}",
		redis.Z{Member: "one", Score: 1},
		redis.Z{Member: "two", Score: 2},
		redis.Z{Member: "three", Score: 3},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res1) // >>> 3

	res2, err := rdb.ZAdd(ctx, "moved:{example}",
		redis.Z{Member: "one", Score: 99},
		redis.Z{Member: "retained", Score: 100},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res2) // >>> 2

	res3, err := rdb.ZMove(ctx, "scores:{example}", "moved:{example}", "MIN").Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res3) // >>> [{1 one}]

	res4, err := rdb.ZMove(ctx, "scores:{example}", "moved:{example}", "MAX").Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res4) // >>> [{3 three}]

	res5, err := rdb.ZRangeWithScores(ctx, "moved:{example}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res5) // >>> [{1 one} {3 three} {100 retained}]

	res6, err := rdb.ZRangeWithScores(ctx, "scores:{example}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res6) // >>> [{2 two}]
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "scores:{example}", "moved:{example}")
	// REMOVE_END

	// Output:
	// 3
	// 2
	// [{1 one}]
	// [{3 three}]
	// [{1 one} {3 three} {100 retained}]
	// [{2 two}]
}

func ExampleClient_bzmove() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "ready:{example}", "processing:{example}")
	// REMOVE_END

	// STEP_START bzmove
	res7, err := rdb.ZAdd(ctx, "ready:{example}",
		redis.Z{Member: "first", Score: 1},
		redis.Z{Member: "second", Score: 2},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res7) // >>> 2

	res8, err := rdb.BZMoveCount(ctx,
		"ready:{example}", "processing:{example}", "MIN", time.Second, 3,
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res8) // >>> [{1 first} {2 second}]
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "ready:{example}", "processing:{example}")
	// REMOVE_END

	// Output:
	// 2
	// [{1 first} {2 second}]
}

func ExampleClient_zmove_byscore() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002")
	// REMOVE_END

	// STEP_START zmove_byscore
	res9, err := rdb.ZAdd(ctx, "bookmarks:{user:42}",
		redis.Z{Member: "bookmark:a", Score: 1699999998},
		redis.Z{Member: "bookmark:b", Score: 1699999999},
		redis.Z{Member: "bookmark:c", Score: 1700000000},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res9) // >>> 3

	res10, err := rdb.ZMoveByScoreCount(ctx,
		"bookmarks:{user:42}", "batch:{user:42}:001",
		"-inf", "(1700000000", 500,
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res10) // >>> [{1.699999998e+09 bookmark:a} {1.699999999e+09 bookmark:b}]

	res11, err := rdb.ZRangeWithScores(ctx, "bookmarks:{user:42}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res11) // >>> [{1.7e+09 bookmark:c}]

	_, err = rdb.ZMoveByScoreCount(ctx,
		"bookmarks:{user:42}", "batch:{user:42}:002",
		"-inf", "(1700000000", 500,
	).Result()

	fmt.Println(err == redis.Nil) // >>> true
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002")
	// REMOVE_END

	// Output:
	// 3
	// [{1.699999998e+09 bookmark:a} {1.699999999e+09 bookmark:b}]
	// [{1.7e+09 bookmark:c}]
	// true
}

func ExampleClient_zmovemember() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "source:{example}", "destination:{example}")
	// REMOVE_END

	// STEP_START zmovemember
	res13, err := rdb.ZAdd(ctx, "source:{example}",
		redis.Z{Member: "one", Score: 1},
		redis.Z{Member: "two", Score: 2},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res13) // >>> 2

	res14, err := rdb.ZAdd(ctx, "destination:{example}",
		redis.Z{Member: "two", Score: 99},
		redis.Z{Member: "retained", Score: 100},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res14) // >>> 2

	res15, err := rdb.ZMoveMember(ctx, "source:{example}", "destination:{example}",
		"missing", "two", "two",
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res15) // >>> [{2 two}]

	res16, err := rdb.ZRangeWithScores(ctx, "source:{example}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res16) // >>> [{1 one}]

	res17, err := rdb.ZRangeWithScores(ctx, "destination:{example}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res17) // >>> [{2 two} {100 retained}]
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "source:{example}", "destination:{example}")
	// REMOVE_END

	// Output:
	// 2
	// 2
	// [{2 two}]
	// [{1 one}]
	// [{2 two} {100 retained}]
}

func ExampleClient_zmovemember_cond() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "source:{conditional}", "destination:{conditional}")
	// REMOVE_END

	// STEP_START zmovemember_cond
	res18, err := rdb.ZAdd(ctx, "source:{conditional}",
		redis.Z{Member: "existing", Score: 1},
		redis.Z{Member: "new", Score: 2},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res18) // >>> 2

	res19, err := rdb.ZAdd(ctx, "destination:{conditional}",
		redis.Z{Member: "existing", Score: 99},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res19) // >>> 1

	res20, err := rdb.ZMoveMemberWithArgs(ctx,
		"source:{conditional}", "destination:{conditional}",
		redis.ZMoveMemberNX, "existing", "new",
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res20) // >>> [{2 new}]

	res21, err := rdb.ZScore(ctx, "source:{conditional}", "existing").Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res21) // >>> 1

	res22, err := rdb.ZMoveMemberWithArgs(ctx,
		"source:{conditional}", "destination:{conditional}",
		redis.ZMoveMemberXX, "existing",
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res22) // >>> [{1 existing}]

	res23, err := rdb.ZRangeWithScores(ctx, "destination:{conditional}", 0, -1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res23) // >>> [{1 existing} {2 new}]
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "source:{conditional}", "destination:{conditional}")
	// REMOVE_END

	// Output:
	// 2
	// 1
	// [{2 new}]
	// 1
	// [{1 existing}]
	// [{1 existing} {2 new}]
}
