// EXAMPLE: bitmap_tutorial
// REMOVE_START
using NRedisStack.Tests;
// REMOVE_END
using StackExchange.Redis;


// REMOVE_START
namespace Doc;
[Collection("DocsTests")]
// REMOVE_END

// HIDE_START
public class BitmapTutorial
// REMOVE_START
: AbstractNRedisStackTest, IDisposable
// REMOVE_END
{
    // REMOVE_START
    public BitmapTutorial(EndpointsFixture fixture) : base(fixture) { }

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
        db.KeyDelete("pings:2024-01-01-00:00");
        //REMOVE_END
        // HIDE_END


        // STEP_START ping
        bool res1 = db.StringSetBit("pings:2024-01-01-00:00", 123, true);
        Console.WriteLine(res1);    // >>> 0

        bool res2 = db.StringGetBit("pings:2024-01-01-00:00", 123);
        Console.WriteLine(res2);    // >>> True

        bool res3 = db.StringGetBit("pings:2024-01-01-00:00", 456);
        Console.WriteLine(res3);    // >>> False
        // STEP_END

        // Tests for 'ping' step.
        // REMOVE_START
        Assert.False(res1);
        Assert.True(res2);
        Assert.False(res3);
        // REMOVE_END


        // STEP_START bitcount
        bool res4 = db.StringSetBit("pings:2024-01-01-00:00", 123, true);
        long res5 = db.StringBitCount("pings:2024-01-01-00:00");
        Console.WriteLine(res5);    // >>> 1
        // STEP_END

        // Tests for 'bitcount' step.
        // REMOVE_START
        Assert.True(res4);
        Assert.Equal(1, res5);
        // REMOVE_END

        // STEP_START bitop_setup

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_and

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_or

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_xor

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_not

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_diff

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_diff1

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_andor

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitop_one

        // Bitwise operations are not supported in NRedisStack.

        // STEP_END

        // STEP_START bitrangeintarray
        db.KeyDelete("members");

        foreach (long offset in new long[] { 1, 7, 9, 30 })
        {
            db.StringSetBit("members", offset, true);
        }

#pragma warning disable SER011 // Experimental in StackExchange.Redis 3.5.0
        long[] res6 = db.StringBitPositions("members", true, 0, -1);
        Console.WriteLine(string.Join(", ", res6));    // >>> 1, 7, 9, 30

        // Passing false lists the clear bits instead of the set bits.
        long[] res7 = db.StringBitPositions("members", false, 28, 31, StringIndexType.Bit);
        Console.WriteLine(string.Join(", ", res7));    // >>> 28, 29, 31

        long[] res8 = db.StringBitPositions("members", true, 0, -1, StringIndexType.Bit, limit: 2);
        Console.WriteLine(string.Join(", ", res8));    // >>> 1, 7

        long[] res9 = db.StringBitPositions("members", true, 8, -1, StringIndexType.Bit, limit: 2);
        Console.WriteLine(string.Join(", ", res9));    // >>> 9, 30

        long[] res10 = db.StringBitPositions("members", true, 0, -1, StringIndexType.Byte, limit: 1);
        Console.WriteLine(string.Join(", ", res10));    // >>> 1, 7

        long[] res11 = db.StringBitPositions("members", true, 1, -1, StringIndexType.Byte, limit: 1);
        Console.WriteLine(string.Join(", ", res11));    // >>> 9
        // STEP_END

        // Tests for 'bitrangeintarray' step.
        // REMOVE_START
        Assert.Equal([1L, 7L, 9L, 30L], res6);
        Assert.Equal([28L, 29L, 31L], res7);
        Assert.Equal([1L, 7L], res8);
        Assert.Equal([9L, 30L], res9);
        Assert.Equal([1L, 7L], res10);
        Assert.Equal([9L], res11);
        db.KeyDelete("members");
        // REMOVE_END

        // HIDE_START
    }
}
// HIDE_END

