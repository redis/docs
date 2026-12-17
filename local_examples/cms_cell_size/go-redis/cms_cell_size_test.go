// EXAMPLE: cms_cell_size
// HIDE_START
package example_commands_test

import (
	"context"
	"fmt"

	"github.com/redis/go-redis/v9"
)

// HIDE_END

func ExampleClient_cms_cell_size() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.Del(ctx, "items")
	// REMOVE_END

	// STEP_START cms_cell_size
	res1, err := rdb.CMSInitByDimCellSize(ctx, "items", 2000, 5, 1).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res1) // >>> OK

	info, err := rdb.CMSInfo(ctx, "items").Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(info.CellSize) // >>> 1

	res2, err := rdb.CMSIncrBy(ctx, "items", "bike:1", 5).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res2) // >>> [5]

	// A negative increment lowers the count.
	res3, err := rdb.CMSIncrBy(ctx, "items", "bike:1", -3).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res3) // >>> [2]
	// STEP_END

	// REMOVE_START
	rdb.Del(ctx, "items")
	// REMOVE_END

	// Output:
	// OK
	// 1
	// [5]
	// [2]
}
