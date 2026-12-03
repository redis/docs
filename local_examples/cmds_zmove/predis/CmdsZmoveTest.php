// EXAMPLE: cmds_zmove
<?php
use Predis\Client as PredisClient;

class CmdsZmoveTest
// REMOVE_START
extends PredisTestCase
// REMOVE_END
{
    public function testCmdsZmove() {
        $r = new PredisClient([
            'scheme'   => 'tcp',
            'host'     => '127.0.0.1',
            'port'     => 6379,
            'password' => '',
            'database' => 0,
        ]);

        // STEP_START zmove
        // REMOVE_START
        $r->del('scores:{example}', 'moved:{example}');
        // REMOVE_END
        $res1 = $r->zadd('scores:{example}', ['one' => 1, 'two' => 2, 'three' => 3]);
        echo $res1 . PHP_EOL;
        // >>> 3

        $res2 = $r->zadd('moved:{example}', ['one' => 99, 'retained' => 100]);
        echo $res2 . PHP_EOL;
        // >>> 2

        $res3 = $r->zmove('scores:{example}', 'moved:{example}', 'MIN');
        echo json_encode($res3) . PHP_EOL;
        // >>> {"one":1}

        $res4 = $r->zmove('scores:{example}', 'moved:{example}', 'MAX');
        echo json_encode($res4) . PHP_EOL;
        // >>> {"three":3}

        $res5 = $r->zrange('moved:{example}', 0, -1, ['withscores' => true]);
        echo json_encode($res5) . PHP_EOL;
        // >>> {"one":"1","three":"3","retained":"100"}

        $res6 = $r->zrange('scores:{example}', 0, -1, ['withscores' => true]);
        echo json_encode($res6) . PHP_EOL;
        // >>> {"two":"2"}
        // STEP_END
        // REMOVE_START
        $this->assertEquals(3, $res1);
        $this->assertEquals(2, $res2);
        $this->assertEquals(['one' => 1.0], $res3);
        $this->assertEquals(['three' => 3.0], $res4);
        $this->assertEquals(['one' => 1.0, 'three' => 3.0, 'retained' => 100.0], $res5);
        $this->assertEquals(['two' => 2.0], $res6);
        $r->del('scores:{example}', 'moved:{example}');
        // REMOVE_END

        // STEP_START bzmove
        // REMOVE_START
        $r->del('ready:{example}', 'processing:{example}');
        // REMOVE_END
        $res7 = $r->zadd('ready:{example}', ['first' => 1, 'second' => 2]);
        echo $res7 . PHP_EOL;
        // >>> 2

        $res8 = $r->bzmove('ready:{example}', 'processing:{example}', 'MIN', 1, 3);
        echo json_encode($res8) . PHP_EOL;
        // >>> {"first":1,"second":2}
        // STEP_END
        // REMOVE_START
        $this->assertEquals(2, $res7);
        $this->assertEquals(['first' => 1.0, 'second' => 2.0], $res8);
        $r->del('ready:{example}', 'processing:{example}');
        // REMOVE_END

        // STEP_START zmove_byscore
        // REMOVE_START
        $r->del('bookmarks:{user:42}', 'batch:{user:42}:001', 'batch:{user:42}:002');
        // REMOVE_END
        $res9 = $r->zadd('bookmarks:{user:42}', [
            'bookmark:a' => 1699999998,
            'bookmark:b' => 1699999999,
            'bookmark:c' => 1700000000,
        ]);
        echo $res9 . PHP_EOL;
        // >>> 3

        $res10 = $r->zmove('bookmarks:{user:42}', 'batch:{user:42}:001', ['-inf', '(1700000000'], 500);
        echo json_encode($res10) . PHP_EOL;
        // >>> {"bookmark:a":1699999998,"bookmark:b":1699999999}

        $res11 = $r->zrange('bookmarks:{user:42}', 0, -1, ['withscores' => true]);
        echo json_encode($res11) . PHP_EOL;
        // >>> {"bookmark:c":"1700000000"}

        $res12 = $r->zmove('bookmarks:{user:42}', 'batch:{user:42}:002', ['-inf', '(1700000000'], 500);
        echo json_encode($res12) . PHP_EOL;
        // >>> null
        // STEP_END
        // REMOVE_START
        $this->assertEquals(3, $res9);
        $this->assertEquals(['bookmark:a' => 1699999998.0, 'bookmark:b' => 1699999999.0], $res10);
        $this->assertEquals(['bookmark:c' => 1700000000.0], $res11);
        $this->assertNull($res12);
        $r->del('bookmarks:{user:42}', 'batch:{user:42}:001', 'batch:{user:42}:002');
        // REMOVE_END

        // STEP_START zmovemember
        // REMOVE_START
        $r->del('source:{example}', 'destination:{example}');
        // REMOVE_END
        $res13 = $r->zadd('source:{example}', ['one' => 1, 'two' => 2]);
        echo $res13 . PHP_EOL;
        // >>> 2

        $res14 = $r->zadd('destination:{example}', ['two' => 99, 'retained' => 100]);
        echo $res14 . PHP_EOL;
        // >>> 2

        $res15 = $r->zmovemember('source:{example}', 'destination:{example}', ['missing', 'two', 'two']);
        echo json_encode($res15) . PHP_EOL;
        // >>> {"two":2}

        $res16 = $r->zrange('source:{example}', 0, -1, ['withscores' => true]);
        echo json_encode($res16) . PHP_EOL;
        // >>> {"one":"1"}

        $res17 = $r->zrange('destination:{example}', 0, -1, ['withscores' => true]);
        echo json_encode($res17) . PHP_EOL;
        // >>> {"two":"2","retained":"100"}
        // STEP_END
        // REMOVE_START
        $this->assertEquals(2, $res13);
        $this->assertEquals(2, $res14);
        $this->assertEquals(['two' => 2.0], $res15);
        $this->assertEquals(['one' => 1.0], $res16);
        $this->assertEquals(['two' => 2.0, 'retained' => 100.0], $res17);
        $r->del('source:{example}', 'destination:{example}');
        // REMOVE_END

        // STEP_START zmovemember_cond
        // REMOVE_START
        $r->del('source:{conditional}', 'destination:{conditional}');
        // REMOVE_END
        $res18 = $r->zadd('source:{conditional}', ['existing' => 1, 'new' => 2]);
        echo $res18 . PHP_EOL;
        // >>> 2

        $res19 = $r->zadd('destination:{conditional}', ['existing' => 99]);
        echo $res19 . PHP_EOL;
        // >>> 1

        $res20 = $r->zmovemember('source:{conditional}', 'destination:{conditional}', ['existing', 'new'], 'NX');
        echo json_encode($res20) . PHP_EOL;
        // >>> {"new":2}

        $res21 = $r->zscore('source:{conditional}', 'existing');
        echo $res21 . PHP_EOL;
        // >>> 1

        $res22 = $r->zmovemember('source:{conditional}', 'destination:{conditional}', ['existing'], 'XX');
        echo json_encode($res22) . PHP_EOL;
        // >>> {"existing":1}

        $res23 = $r->zrange('destination:{conditional}', 0, -1, ['withscores' => true]);
        echo json_encode($res23) . PHP_EOL;
        // >>> {"existing":"1","new":"2"}
        // STEP_END
        // REMOVE_START
        $this->assertEquals(2, $res18);
        $this->assertEquals(1, $res19);
        $this->assertEquals(['new' => 2.0], $res20);
        $this->assertEquals('1', $res21);
        $this->assertEquals(['existing' => 1.0], $res22);
        $this->assertEquals(['existing' => 1.0, 'new' => 2.0], $res23);
        $r->del('source:{conditional}', 'destination:{conditional}');
        // REMOVE_END
    }
}
