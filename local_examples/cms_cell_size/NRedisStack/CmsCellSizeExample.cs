// EXAMPLE: cms_cell_size
// HIDE_START
using NRedisStack.RedisStackCommands;
using StackExchange.Redis;
// HIDE_END
// REMOVE_START
using NRedisStack.Tests;

namespace Doc;

[Collection("DocsTests")]
// REMOVE_END

// HIDE_START
public class CmsCellSizeExample
// REMOVE_START
    : AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public CmsCellSizeExample(EndpointsFixture fixture) : base(fixture) { }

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
        var cms = db.CMS();
        // REMOVE_START
        // Clear any keys here before using them in tests.
        db.KeyDelete("items");
        // REMOVE_END
        // HIDE_END

        // STEP_START cms_cell_size
        bool res1 = cms.InitByDim("items", 2000, 5, 1);
        Console.WriteLine(res1);    // >>> True

        var info = cms.Info("items");
        Console.WriteLine(info.CellSize);    // >>> 1

        long res2 = cms.IncrBy("items", "bike:1", 5);
        Console.WriteLine(res2);    // >>> 5

        // A negative increment lowers the count.
        long res3 = cms.IncrBy("items", "bike:1", -3);
        Console.WriteLine(res3);    // >>> 2
        // STEP_END

        // REMOVE_START
        Assert.True(res1);
        Assert.Equal(1, info.CellSize);
        Assert.Equal(5, res2);
        Assert.Equal(2, res3);
        db.KeyDelete("items");
        // REMOVE_END

        // HIDE_START
        muxer.Close();
    }
}
// HIDE_END
