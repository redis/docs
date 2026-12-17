// EXAMPLE: hnsw_sq8
// HIDE_START
package example_commands_test

import (
	"context"
	"fmt"

	"github.com/redis/go-redis/v9"
)

// HIDE_END

func ExampleClient_hnsw_sq8() {
	ctx := context.Background()

	rdb := redis.NewClient(&redis.Options{
		Addr:     "localhost:6379",
		Password: "", // no password docs
		DB:       0,  // use default DB
	})

	// REMOVE_START
	rdb.FTDropIndex(ctx, "sq8_idx")
	// REMOVE_END

	// STEP_START hnsw_sq8
	res1, err := rdb.FTCreate(ctx,
		"sq8_idx",
		&redis.FTCreateOptions{
			OnHash: true,
			Prefix: []any{"sq8:"},
		},
		&redis.FieldSchema{
			FieldName: "embedding",
			FieldType: redis.SearchFieldTypeVector,
			VectorArgs: &redis.FTVectorArgs{
				HNSWOptions: &redis.FTHNSWOptions{
					Type:              "FLOAT32",
					Dim:               4,
					DistanceMetric:    "COSINE",
					Compression:       "SQ8",
					TrainingThreshold: 1024,
				},
			},
		},
	).Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(res1) // >>> OK

	info, err := rdb.FTInfo(ctx, "sq8_idx").Result()

	if err != nil {
		panic(err)
	}

	fmt.Println(info.Attributes[0].Compression)       // >>> SQ8
	fmt.Println(info.Attributes[0].TrainingThreshold) // >>> 1024
	// STEP_END

	// REMOVE_START
	rdb.FTDropIndex(ctx, "sq8_idx")
	// REMOVE_END

	// Output:
	// OK
	// SQ8
	// 1024
}
