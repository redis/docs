// EXAMPLE: cmds_set_expiration
// HIDE_START
using StackExchange.Redis;
// HIDE_END
// REMOVE_START
using NRedisStack.Tests;

namespace Doc;

[Collection("DocsTests")]
// REMOVE_END

// HIDE_START
public class CmdsSetExpirationExample
// REMOVE_START
    : AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public CmdsSetExpirationExample(EndpointsFixture fixture) : base(fixture) { }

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
        // REMOVE_START
        // Clear any keys here before using them in tests.
        db.KeyDelete(["myset", "no-key"]);
        // REMOVE_END
        // HIDE_END

        // STEP_START saddex
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        bool saddexRes1 = db.SetAdd("myset", ["member1", "member2"], TimeSpan.FromSeconds(300));
        Console.WriteLine(saddexRes1);    // >>> True

        long[] saddexRes2 = db.SetMemberGetTimeToLive("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", saddexRes2));    // >>> 299998, 299998 (for example)

        bool saddexRes3 = db.SetAdd("myset", ["member2", "member3"], TimeSpan.FromSeconds(60), When.NotExists);
        Console.WriteLine(saddexRes3);    // >>> False

        bool saddexRes4 = db.SetAdd("myset", ["member1", "member3"], Expiration.KeepTtl);
        Console.WriteLine(saddexRes4);    // >>> True

        long[] saddexRes5 = db.SetMemberGetTimeToLive("myset", ["member1", "member2", "member3"]);
        Console.WriteLine(string.Join(", ", saddexRes5));    // >>> 299997, 299997, -1 (for example)
        // STEP_END
        // REMOVE_START
        Assert.True(saddexRes1);
        Assert.Equal(2, saddexRes2.Length);
        Assert.All(saddexRes2, ttl => Assert.InRange(ttl, 295000, 300000));
        Assert.False(saddexRes3);
        Assert.True(saddexRes4);
        Assert.Equal(3, saddexRes5.Length);
        Assert.InRange(saddexRes5[0], 295000, 300000);
        Assert.InRange(saddexRes5[1], 295000, 300000);
        Assert.Equal(-1, saddexRes5[2]);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START sexpire
        // REMOVE_START
        db.KeyDelete(["myset", "no-key"]);
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        // A whole number of seconds is sent as SEXPIRE.
        ExpireResult[] sexpireRes1 = db.SetMemberExpire("no-key", ["member1", "member2"], TimeSpan.FromSeconds(20), ExpireWhen.HasNoExpiry);
        Console.WriteLine(string.Join(", ", sexpireRes1));    // >>> NoSuchField, NoSuchField

        long sexpireRes2 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(sexpireRes2);    // >>> 2

        ExpireResult[] sexpireRes3 = db.SetMemberExpire("myset", ["member1", "member2", "member3"], TimeSpan.FromSeconds(10));
        Console.WriteLine(string.Join(", ", sexpireRes3));    // >>> Success, Success, NoSuchField

        ExpireResult[] sexpireRes4 = db.SetMemberExpire("myset", ["member1"], TimeSpan.FromSeconds(20), ExpireWhen.HasNoExpiry);
        Console.WriteLine(string.Join(", ", sexpireRes4));    // >>> ConditionNotMet

        ExpireResult[] sexpireRes5 = db.SetMemberExpire("myset", ["member1"], TimeSpan.FromSeconds(20), ExpireWhen.GreaterThanCurrentExpiry);
        Console.WriteLine(string.Join(", ", sexpireRes5));    // >>> Success

        long[] sexpireRes6 = db.SetMemberGetTimeToLive("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", sexpireRes6));    // >>> 19998, 9998 (for example)
        // STEP_END
        // REMOVE_START
        Assert.Equal([ExpireResult.NoSuchField, ExpireResult.NoSuchField], sexpireRes1);
        Assert.Equal(2, sexpireRes2);
        Assert.Equal([ExpireResult.Success, ExpireResult.Success, ExpireResult.NoSuchField], sexpireRes3);
        Assert.Equal([ExpireResult.ConditionNotMet], sexpireRes4);
        Assert.Equal([ExpireResult.Success], sexpireRes5);
        Assert.Equal(2, sexpireRes6.Length);
        Assert.InRange(sexpireRes6[0], 15000, 20000);
        Assert.InRange(sexpireRes6[1], 5000, 10000);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START spexpire
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long spexpireRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(spexpireRes1);    // >>> 2

        // A TTL that isn't a whole number of seconds is sent as SPEXPIRE.
        ExpireResult[] spexpireRes2 = db.SetMemberExpire("myset", ["member1", "member2"], TimeSpan.FromMilliseconds(2500));
        Console.WriteLine(string.Join(", ", spexpireRes2));    // >>> Success, Success

        ExpireResult[] spexpireRes3 = db.SetMemberExpire("myset", ["member1"], TimeSpan.FromMilliseconds(750), ExpireWhen.LessThanCurrentExpiry);
        Console.WriteLine(string.Join(", ", spexpireRes3));    // >>> Success

        long[] spexpireRes4 = db.SetMemberGetTimeToLive("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", spexpireRes4));    // >>> 741, 2488 (for example)
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, spexpireRes1);
        Assert.Equal([ExpireResult.Success, ExpireResult.Success], spexpireRes2);
        Assert.Equal([ExpireResult.Success], spexpireRes3);
        Assert.Equal(2, spexpireRes4.Length);
        Assert.InRange(spexpireRes4[0], 1, 750);
        Assert.InRange(spexpireRes4[1], 1, 2500);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START sexpireat
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long sexpireatRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(sexpireatRes1);    // >>> 2

        // A timestamp with a whole number of seconds is sent as SEXPIREAT.
        // 4102444800 is 2100-01-01T00:00:00Z as Unix time.
        DateTime future = new(2100, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        ExpireResult[] sexpireatRes2 = db.SetMemberExpire("myset", ["member1"], future);
        Console.WriteLine(string.Join(", ", sexpireatRes2));    // >>> Success

        // The expiration time is returned as Unix time in milliseconds.
        long[] sexpireatRes3 = db.SetMemberGetExpireDateTime("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", sexpireatRes3));    // >>> 4102444800000, -1

        // A timestamp in the past deletes the member immediately.
        DateTime past = new(1970, 1, 1, 0, 0, 1, DateTimeKind.Utc);
        ExpireResult[] sexpireatRes4 = db.SetMemberExpire("myset", ["member2"], past);
        Console.WriteLine(string.Join(", ", sexpireatRes4));    // >>> Due

        RedisValue[] sexpireatRes5 = db.SetMembers("myset");
        Console.WriteLine(string.Join(", ", sexpireatRes5));    // >>> member1
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, sexpireatRes1);
        Assert.Equal([ExpireResult.Success], sexpireatRes2);
        Assert.Equal([4102444800000L, -1L], sexpireatRes3);
        Assert.Equal([ExpireResult.Due], sexpireatRes4);
        Assert.Equal(["member1"], sexpireatRes5.Select(m => (string)m!));
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START spexpireat
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long spexpireatRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(spexpireatRes1);    // >>> 2

        // A timestamp that isn't a whole number of seconds is sent as SPEXPIREAT.
        DateTime futureMs = new(2100, 1, 1, 0, 0, 0, 500, DateTimeKind.Utc);
        ExpireResult[] spexpireatRes2 = db.SetMemberExpire("myset", ["member1"], futureMs);
        Console.WriteLine(string.Join(", ", spexpireatRes2));    // >>> Success

        ExpireResult[] spexpireatRes3 = db.SetMemberExpire("myset", ["member2"], futureMs, ExpireWhen.HasExpiry);
        Console.WriteLine(string.Join(", ", spexpireatRes3));    // >>> ConditionNotMet

        long[] spexpireatRes4 = db.SetMemberGetExpireDateTime("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", spexpireatRes4));    // >>> 4102444800500, -1
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, spexpireatRes1);
        Assert.Equal([ExpireResult.Success], spexpireatRes2);
        Assert.Equal([ExpireResult.ConditionNotMet], spexpireatRes3);
        Assert.Equal([4102444800500L, -1L], spexpireatRes4);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START spexpiretime
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long spexpiretimeRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(spexpiretimeRes1);    // >>> 2

        ExpireResult[] spexpiretimeRes2 = db.SetMemberExpire("myset", ["member1"], TimeSpan.FromMinutes(5));
        Console.WriteLine(string.Join(", ", spexpiretimeRes2));    // >>> Success

        long[] spexpiretimeRes3 = db.SetMemberGetExpireDateTime("myset", ["member1", "member2", "member3"]);
        Console.WriteLine(string.Join(", ", spexpiretimeRes3));    // >>> 1792684427589, -1, -2 (for example)
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, spexpiretimeRes1);
        Assert.Equal([ExpireResult.Success], spexpiretimeRes2);
        Assert.Equal(3, spexpiretimeRes3.Length);
        Assert.InRange(
            spexpiretimeRes3[0],
            DateTimeOffset.UtcNow.AddMinutes(5).AddSeconds(-5).ToUnixTimeMilliseconds(),
            DateTimeOffset.UtcNow.AddMinutes(5).AddSeconds(5).ToUnixTimeMilliseconds());
        Assert.Equal(-1, spexpiretimeRes3[1]);
        Assert.Equal(-2, spexpiretimeRes3[2]);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START spttl
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long spttlRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(spttlRes1);    // >>> 2

        ExpireResult[] spttlRes2 = db.SetMemberExpire("myset", ["member1"], TimeSpan.FromMinutes(5));
        Console.WriteLine(string.Join(", ", spttlRes2));    // >>> Success

        long[] spttlRes3 = db.SetMemberGetTimeToLive("myset", ["member1", "member2", "member3"]);
        Console.WriteLine(string.Join(", ", spttlRes3));    // >>> 299993, -1, -2 (for example)
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, spttlRes1);
        Assert.Equal([ExpireResult.Success], spttlRes2);
        Assert.Equal(3, spttlRes3.Length);
        Assert.InRange(spttlRes3[0], 295000, 300000);
        Assert.Equal(-1, spttlRes3[1]);
        Assert.Equal(-2, spttlRes3[2]);
        db.KeyDelete("myset");
        // REMOVE_END

        // STEP_START spersist
        // REMOVE_START
        db.KeyDelete("myset");
        // REMOVE_END
#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long spersistRes1 = db.SetAdd("myset", ["member1", "member2"]);
        Console.WriteLine(spersistRes1);    // >>> 2

        ExpireResult[] spersistRes2 = db.SetMemberExpire("myset", ["member1", "member2"], TimeSpan.FromSeconds(300));
        Console.WriteLine(string.Join(", ", spersistRes2));    // >>> Success, Success

        PersistResult[] spersistRes3 = db.SetMemberPersist("myset", ["member2"]);
        Console.WriteLine(string.Join(", ", spersistRes3));    // >>> Success

        long[] spersistRes4 = db.SetMemberGetTimeToLive("myset", ["member1", "member2"]);
        Console.WriteLine(string.Join(", ", spersistRes4));    // >>> 299996, -1 (for example)

        PersistResult[] spersistRes5 = db.SetMemberPersist("myset", ["member2", "member3"]);
        Console.WriteLine(string.Join(", ", spersistRes5));    // >>> ConditionNotMet, NoSuchField
        // STEP_END
        // REMOVE_START
        Assert.Equal(2, spersistRes1);
        Assert.Equal([ExpireResult.Success, ExpireResult.Success], spersistRes2);
        Assert.Equal([PersistResult.Success], spersistRes3);
        Assert.Equal(2, spersistRes4.Length);
        Assert.InRange(spersistRes4[0], 295000, 300000);
        Assert.Equal(-1, spersistRes4[1]);
        Assert.Equal([PersistResult.ConditionNotMet, PersistResult.NoSuchField], spersistRes5);
        db.KeyDelete("myset");
        // REMOVE_END

        // HIDE_START
        muxer.Close();
    }
}
// HIDE_END
