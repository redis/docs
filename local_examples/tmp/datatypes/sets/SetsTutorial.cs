// EXAMPLE: sets_tutorial
// BINDER_ID netsync-dt-set
// REMOVE_START
using NRedisStack.Tests;
// REMOVE_END
// HIDE_START
using StackExchange.Redis;
// HIDE_END

//REMOVE_START
namespace Doc;

[Collection("DocsTests")]
//REMOVE_END

// HIDE_START
public class SetsExample
// REMOVE_START
: AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public SetsExample(EndpointsFixture fixture) : base(fixture) { }

    [SkippableFact]
    // REMOVE_END
    public void Run()
    {
        //REMOVE_START
        // This is needed because we're constructing ConfigurationOptions in the test before calling GetConnection
        SkipIfTargetConnectionDoesNotExist(EndpointsFixture.Env.Standalone);
        var _ = GetCleanDatabase(EndpointsFixture.Env.Standalone);
        //REMOVE_END
        var muxer = ConnectionMultiplexer.Connect("localhost:6379");
        var db = muxer.GetDatabase();
        //REMOVE_START
        // Clear any keys here before using them in tests.
        bool delRes = db.KeyDelete("bikes:racing:france");
        delRes = db.KeyDelete("bikes:racing:usa");
        delRes = db.KeyDelete("{bikes:racing}:france");
        delRes = db.KeyDelete("{bikes:racing}:usa");
        delRes = db.KeyDelete("{bikes:racing}:italy");
        //REMOVE_END
        // HIDE_END


        // STEP_START sadd
        long res1 = db.SetAdd("bikes:racing:france", ["bike:1"]);
        Console.WriteLine(res1);    // >>> 1

        long res2 = db.SetAdd("bikes:racing:france", ["bike:1"]);
        Console.WriteLine(res2);    // >>> 0

        long res3 = db.SetAdd("bikes:racing:france", ["bike:2", "bike:3"]);
        Console.WriteLine(res3);    // >>> 2

        long res4 = db.SetAdd("bikes:racing:usa", ["bike:1", "bike:4"]);
        Console.WriteLine(res4);    // >>> 2
        // STEP_END

        // Tests for 'sadd' step.
        // REMOVE_START
        Assert.Equal(1, res1);
        Assert.Equal(0, res2);
        Assert.Equal(2, res3);
        Assert.Equal(2, res4);
        // REMOVE_END


        // STEP_START sismember
        bool res5 = db.SetContains("bikes:racing:france", "bike:1");
        Console.WriteLine(res5);    // >>> True

        bool res6 = db.SetContains("bikes:racing:usa", "bike:2");
        Console.WriteLine(res6);    // >>> False
        // STEP_END

        // Tests for 'sismember' step.
        // REMOVE_START
        Assert.True(res5);
        Assert.False(res6);
        // REMOVE_END


        // STEP_START sinter
        long res7 = db.SetAdd("{bikes:racing}:france", ["bike:1", "bike:2", "bike:3"]);
        long res8 = db.SetAdd("{bikes:racing}:usa", ["bike:1", "bike:4"]);

        RedisValue[] res9 = db.SetCombine(SetOperation.Intersect, ["{bikes:racing}:france", "{bikes:racing}:usa"]);
        Console.WriteLine(string.Join(", ", res9)); // >>> bike:1
        // STEP_END

        // Tests for 'sinter' step.
        // REMOVE_START
        Assert.Equal(3, res7);
        Assert.Equal(2, res8);
        Assert.Equal("bike:1", string.Join(", ", res9));
        // REMOVE_END


        // STEP_START scard
        long res10 = db.SetAdd("bikes:racing:france", ["bike:1", "bike:2", "bike:3"]);
        long res11 = db.SetLength("bikes:racing:france");
        Console.WriteLine(res11);   // >>> 3
        // STEP_END

        // Tests for 'scard' step.
        // REMOVE_START
        Assert.Equal(3, res11);
        // REMOVE_END


        // STEP_START sadd_smembers
        db.KeyDelete("bikes:racing:france");

        long res12 = db.SetAdd("bikes:racing:france", ["bike:1", "bike:2", "bike:3"]);
        RedisValue[] res13 = db.SetMembers("bikes:racing:france");
        Console.WriteLine(string.Join(", ", res13));    // >>> bike:3, bike:2, bike:1
        // STEP_END

        // Tests for 'sadd_smembers' step.
        // REMOVE_START
        Assert.Equal(3, res12);
        // REMOVE_END


        // STEP_START smismember
        // Recreate the set so this example runs on its own.
        db.KeyDelete("bikes:racing:france");
        db.SetAdd("bikes:racing:france", ["bike:1", "bike:2", "bike:3"]);

        bool res14 = db.SetContains("bikes:racing:france", "bike:1");
        Console.WriteLine(res14);   // >>> true

        bool[] res15 = db.SetContains("bikes:racing:france", ["bike:2", "bike:3", "bike:4"]);
        Console.WriteLine(string.Join(", ", res15));    // >>> True, True, False
        // STEP_END

        // Tests for 'smismember' step.
        // REMOVE_START
        Assert.True(res14);
        Assert.Equal("True, True, False", string.Join(", ", res15));
        // REMOVE_END


        // STEP_START sdiff
        long res16 = db.SetAdd("{bikes:racing}:france", ["bike:1", "bike:2", "bike:3"]);
        long res17 = db.SetAdd("{bikes:racing}:usa", ["bike:1", "bike:4"]);
        RedisValue[] res18 = db.SetCombine(SetOperation.Difference, ["{bikes:racing}:france", "{bikes:racing}:usa"]);
        Console.WriteLine(string.Join(", ", res18));    // >>> bike:2, bike:3
        // STEP_END

        // Tests for 'sdiff' step.
        // REMOVE_START
        Assert.Equal(0, res16);
        Assert.Equal(0, res17);
        // REMOVE_END


        // STEP_START multisets
        db.KeyDelete("{bikes:racing}:france");
        db.KeyDelete("{bikes:racing}:usa");
        db.KeyDelete("{bikes:racing}:italy");

        long res19 = db.SetAdd("{bikes:racing}:france", ["bike:1", "bike:2", "bike:3"]);
        long res20 = db.SetAdd("{bikes:racing}:usa", ["bike:1", "bike:4"]);
        long res21 = db.SetAdd("{bikes:racing}:italy", ["bike:1", "bike:2", "bike:3", "bike:4"]);

        RedisValue[] res22 = db.SetCombine(SetOperation.Intersect, ["{bikes:racing}:france", "{bikes:racing}:usa", "{bikes:racing}:italy"
        ]);
        Console.WriteLine(string.Join(", ", res22));    // >>> bike:1

        RedisValue[] res23 = db.SetCombine(SetOperation.Union, ["{bikes:racing}:france", "{bikes:racing}:usa", "{bikes:racing}:italy"
        ]);
        Console.WriteLine(string.Join(", ", res23));    // >>> bike:1, bike:2, bike:3, bike:4

        RedisValue[] res24 = db.SetCombine(SetOperation.Difference, ["{bikes:racing}:france", "{bikes:racing}:usa", "{bikes:racing}:italy"
        ]);
        Console.WriteLine(string.Join(", ", res24));    // >>> <empty set>

        RedisValue[] res25 = db.SetCombine(SetOperation.Difference, ["{bikes:racing}:usa", "{bikes:racing}:france"]);
        Console.WriteLine(string.Join(", ", res25));    // >>> bike:4

        RedisValue[] res26 = db.SetCombine(SetOperation.Difference, ["{bikes:racing}:france", "{bikes:racing}:usa"]);
        Console.WriteLine(string.Join(", ", res26));    // >>> bike:2, bike:3
        // STEP_END

        // Tests for 'multisets' step.
        // REMOVE_START
        Assert.Equal(3, res19);
        Assert.Equal(2, res20);
        Assert.Equal(4, res21);
        Assert.Equal("bike:1", string.Join(", ", res22));
        Assert.Equal("", string.Join(", ", res24));
        Assert.Equal("bike:4", string.Join(", ", res25));
        // REMOVE_END


        // STEP_START srem
        db.KeyDelete("bikes:racing:france");

        long res27 = db.SetAdd("bikes:racing:france", ["bike:1", "bike:2", "bike:3", "bike:4", "bike:5"]);

        bool res28 = db.SetRemove("bikes:racing:france", "bike:1");
        Console.WriteLine(res28);   // >>> True

        RedisValue res29 = db.SetPop("bikes:racing:france");
        Console.WriteLine(res29);   // >>> bike:3

        RedisValue[] res30 = db.SetMembers("bikes:racing:france");
        Console.WriteLine(string.Join(", ", res30));    // >>> bike:2, bike:4, bike:5

        RedisValue res31 = db.SetRandomMember("bikes:racing:france");
        Console.WriteLine(res31);   // >>> bike:4
        // STEP_END

        // Tests for 'srem' step.
        // REMOVE_START
        Assert.Equal(5, res27);
        Assert.True(res28);
        // REMOVE_END


        // STEP_START member_expiration
        db.KeyDelete("bikes:reserved");

#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        bool res32 = db.SetAdd("bikes:reserved", ["bike:1", "bike:2"], TimeSpan.FromSeconds(900));
        Console.WriteLine(res32);   // >>> True

        bool res33 = db.SetAdd("bikes:reserved", "bike:3");
        Console.WriteLine(res33);   // >>> True

        long[] res34 = db.SetMemberGetTimeToLive("bikes:reserved", ["bike:1", "bike:2", "bike:3"]);
        Console.WriteLine(string.Join(", ", res34));    // >>> 899998, 899998, -1 (for example)
        // STEP_END

        // Tests for 'member_expiration' step.
        // REMOVE_START
        Assert.True(res32);
        Assert.True(res33);
        Assert.Equal(3, res34.Length);
        Assert.InRange(res34[0], 895000, 900000);
        Assert.InRange(res34[1], 895000, 900000);
        Assert.Equal(-1, res34[2]);
        db.KeyDelete("bikes:reserved");
        // REMOVE_END


        // STEP_START member_expiration_ms
        db.KeyDelete("bikes:reserved");
        db.SetAdd("bikes:reserved", ["bike:1", "bike:2"]);

#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        // A TTL that isn't a whole number of seconds is sent as SPEXPIRE.
        ExpireResult[] res35 = db.SetMemberExpire("bikes:reserved", ["bike:1"], TimeSpan.FromMilliseconds(60500));
        Console.WriteLine(string.Join(", ", res35));    // >>> Success

        long[] res36 = db.SetMemberGetTimeToLive("bikes:reserved", ["bike:1", "bike:2"]);
        Console.WriteLine(string.Join(", ", res36));    // >>> 60494, -1 (for example)

        PersistResult[] res37 = db.SetMemberPersist("bikes:reserved", ["bike:1"]);
        Console.WriteLine(string.Join(", ", res37));    // >>> Success

        long[] res38 = db.SetMemberGetTimeToLive("bikes:reserved", ["bike:1"]);
        Console.WriteLine(string.Join(", ", res38));    // >>> -1
        // STEP_END

        // Tests for 'member_expiration_ms' step.
        // REMOVE_START
        Assert.Equal([ExpireResult.Success], res35);
        Assert.Equal(2, res36.Length);
        Assert.InRange(res36[0], 55000, 60500);
        Assert.Equal(-1, res36[1]);
        Assert.Equal([PersistResult.Success], res37);
        Assert.Equal([-1L], res38);
        db.KeyDelete("bikes:reserved");
        // REMOVE_END


        // STEP_START member_expiration_at
        db.KeyDelete("bikes:reserved");
        db.SetAdd("bikes:reserved", ["bike:1", "bike:2"]);

#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        // 4102444800 is an example Unix time in the future (2100-01-01T00:00:00Z).
        DateTime expiryTime = new(2100, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        ExpireResult[] res39 = db.SetMemberExpire("bikes:reserved", ["bike:1"], expiryTime);
        Console.WriteLine(string.Join(", ", res39));    // >>> Success

        long[] res40 = db.SetMemberGetExpireDateTime("bikes:reserved", ["bike:1", "bike:2"]);
        Console.WriteLine(string.Join(", ", res40));    // >>> 4102444800000, -1
        // STEP_END

        // Tests for 'member_expiration_at' step.
        // REMOVE_START
        Assert.Equal([ExpireResult.Success], res39);
        Assert.Equal([4102444800000L, -1L], res40);
        db.KeyDelete("bikes:reserved");
        // REMOVE_END


        // HIDE_START
    }
}
// HIDE_END

