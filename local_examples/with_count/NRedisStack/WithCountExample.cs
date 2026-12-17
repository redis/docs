// EXAMPLE: with_count
// HIDE_START
using NRedisStack.RedisStackCommands;
using NRedisStack.Search;
using NRedisStack.Search.Literals.Enums;
using StackExchange.Redis;
// HIDE_END
// REMOVE_START
using NRedisStack.Tests;

namespace Doc;

[Collection("DocsTests")]
// REMOVE_END

// HIDE_START
public class WithCountExample
// REMOVE_START
    : AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public WithCountExample(EndpointsFixture fixture) : base(fixture) { }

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
        try { ft.DropIndex("idx:items"); } catch { }
        for (int i = 0; i < 20; i++) db.KeyDelete($"item:{i}");
        // REMOVE_END
        // HIDE_END

        // STEP_START with_count
        var schema = new Schema().AddNumericField("price", sortable: true);

        ft.Create(
            "idx:items",
            new FTCreateParams().On(IndexDataType.HASH).Prefix("item:"),
            schema);

        for (int i = 0; i < 20; i++)
        {
            db.HashSet($"item:{i}", [new("price", 10 + i)]);
        }

        // Ask Redis to stop as soon as it has the three results.
        var withoutCount = new Query("@price:[0 +inf]")
            .SetSortBy("price")
            .Limit(0, 3)
            .SetWithCount(false);

        SearchResult res1 = ft.Search("idx:items", withoutCount);
        Console.WriteLine(res1.TotalResults);    // >>> 3

        // Ask Redis to count every match.
        var withCount = new Query("@price:[0 +inf]")
            .SetSortBy("price")
            .Limit(0, 3)
            .SetWithCount(true);

        SearchResult res2 = ft.Search("idx:items", withCount);
        Console.WriteLine(res2.TotalResults);    // >>> 20
        // STEP_END

        // REMOVE_START
        Assert.Equal(3, res1.Documents.Count);
        Assert.Equal(3, res1.TotalResults);
        Assert.Equal(3, res2.Documents.Count);
        Assert.Equal(20, res2.TotalResults);
        ft.DropIndex("idx:items");
        for (int i = 0; i < 20; i++) db.KeyDelete($"item:{i}");
        // REMOVE_END

        // HIDE_START
        muxer.Close();
    }
}
// HIDE_END
