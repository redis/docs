// EXAMPLE: cms_cell_size
<?php
// REMOVE_START
use PHPUnit\Framework\TestCase;
// REMOVE_END
use Predis\Client as PredisClient;

class CmsCellSizeTest
// REMOVE_START
extends TestCase
// REMOVE_END
{
    public function testCmsCellSize(): void
    {
        $redis = new PredisClient([
            'scheme' => 'tcp',
            'host'   => '127.0.0.1',
            'port'   => 6379,
        ]);
        // REMOVE_START
        $redis->del('items');
        // REMOVE_END

        // STEP_START cms_cell_size
        $res1 = $redis->cmsinitbydim('items', 2000, 5, 1);
        echo $res1 . PHP_EOL; // >>> OK

        $info = $redis->cmsinfo('items');
        echo $info['cell_size'] . PHP_EOL; // >>> 1

        $res2 = $redis->cmsincrby('items', 'bike:1', 5);
        echo json_encode($res2) . PHP_EOL; // >>> [5]

        // A negative increment lowers the count.
        $res3 = $redis->cmsincrby('items', 'bike:1', -3);
        echo json_encode($res3) . PHP_EOL; // >>> [2]
        // STEP_END

        // REMOVE_START
        $this->assertEquals('OK', $res1);
        $this->assertEquals(1, $info['cell_size']);
        $this->assertEquals([5], $res2);
        $this->assertEquals([2], $res3);
        $redis->del('items');
        // REMOVE_END
    }
}
