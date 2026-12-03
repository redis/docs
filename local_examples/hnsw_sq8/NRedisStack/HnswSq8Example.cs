// EXAMPLE: hnsw_sq8
// HIDE_START
using NRedisStack.RedisStackCommands;
using NRedisStack.Search;
using NRedisStack.Search.Literals.Enums;
using StackExchange.Redis;
using static NRedisStack.Search.Schema;
// HIDE_END
// REMOVE_START
using NRedisStack.Tests;

namespace Doc;

[Collection("DocsTests")]
// REMOVE_END

// HIDE_START
public class HnswSq8Example
// REMOVE_START
    : AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public HnswSq8Example(EndpointsFixture fixture) : base(fixture) { }

    [Fact]
    // REMOVE_END
    public void Run()
    {
        // REMOVE_START
        // This is needed because we're constructing ConfigurationOptions in the test before calling GetConnection
        SkipIfTargetConnectionDoesNotExist(EndpointsFixture.Env.Standalone);
        var _ = GetCleanDatabase(EndpointsFixture.Env.Standalone);
        // REMOVE_END
        var muxer = ConnectionMultiplexer.Connect("localhost:6379");
        var db = muxer.GetDatabase();
        var ft = db.FT();
        // REMOVE_START
        // Clear any keys here before using them in tests.
        try { ft.DropIndex("sq8_idx"); } catch { }
        // REMOVE_END
        // HIDE_END

        // STEP_START hnsw_sq8
        var schema = new Schema()
            .AddHnswVectorField(
                "embedding",
                VectorField.VectorType.FLOAT32,
                4,
                VectorField.VectorDistanceMetric.CosineDistance,
                compressionAlgorithm: VectorField.VectorCompressionAlgorithm.SQ8,
                trainingThreshold: 1024);

        bool res1 = ft.Create(
            "sq8_idx",
            new FTCreateParams().On(IndexDataType.HASH).Prefix("sq8:"),
            schema);
        Console.WriteLine(res1);    // >>> True

        var info = ft.Info("sq8_idx");
        Console.WriteLine(info.Attributes[0]["compression"]);    // >>> SQ8
        Console.WriteLine(info.Attributes[0]["training_threshold"]);    // >>> 1024
        // STEP_END

        // REMOVE_START
        Assert.True(res1);
        Assert.Equal("SQ8", info.Attributes[0]["compression"].ToString());
        Assert.Equal("1024", info.Attributes[0]["training_threshold"].ToString());
        ft.DropIndex("sq8_idx");
        // REMOVE_END

        // HIDE_START
        muxer.Close();
    }
}
// HIDE_END
