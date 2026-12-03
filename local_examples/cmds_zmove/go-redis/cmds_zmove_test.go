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
