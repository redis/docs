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
    }
}
