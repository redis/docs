// EXAMPLE: cmds_zmove
// HIDE_START
package io.redis.examples;

import redis.clients.jedis.RedisClient;
import redis.clients.jedis.args.SortedSetOption;
import redis.clients.jedis.resps.Tuple;
// HIDE_END

// REMOVE_START
import org.junit.jupiter.api.Test;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
// REMOVE_END

public class CmdsZmoveExample {

  @Test
  public void run() {
    // HIDE_START
    RedisClient jedis = RedisClient.create("redis://localhost:6379");
    // HIDE_END

    // STEP_START zmove
    // REMOVE_START
    jedis.del("scores:{example}", "moved:{example}");
    // REMOVE_END
    long res1 = jedis.zadd("scores:{example}", new HashMap<String, Double>() {{
      put("one", 1d);
      put("two", 2d);
      put("three", 3d);
    }});
    System.out.println(res1); // >>> 3

    long res2 = jedis.zadd("moved:{example}", new HashMap<String, Double>() {{
      put("one", 99d);
      put("retained", 100d);
    }});
    System.out.println(res2); // >>> 2

    List<Tuple> res3 = jedis.zmove("scores:{example}", "moved:{example}", SortedSetOption.MIN);
    System.out.println(res3); // >>> [[one,1.0]]

    List<Tuple> res4 = jedis.zmove("scores:{example}", "moved:{example}", SortedSetOption.MAX);
    System.out.println(res4); // >>> [[three,3.0]]

    List<Tuple> res5 = jedis.zrangeWithScores("moved:{example}", 0, -1);
    System.out.println(res5); // >>> [[one,1.0], [three,3.0], [retained,100.0]]

    List<Tuple> res6 = jedis.zrangeWithScores("scores:{example}", 0, -1);
    System.out.println(res6); // >>> [[two,2.0]]
    // STEP_END
    // REMOVE_START
    assertEquals(3, res1);
    assertEquals(2, res2);
    assertEquals(1, res3.size());
    assertEquals("one", res3.get(0).getElement());
    assertEquals(1, res4.size());
    assertEquals("three", res4.get(0).getElement());
    assertEquals(3, res5.size());
    assertEquals(1, res6.size());
    jedis.del("scores:{example}", "moved:{example}");
    // REMOVE_END

    // STEP_START bzmove
    // REMOVE_START
    jedis.del("ready:{example}", "processing:{example}");
    // REMOVE_END
    long res7 = jedis.zadd("ready:{example}", new HashMap<String, Double>() {{
      put("first", 1d);
      put("second", 2d);
    }});
    System.out.println(res7); // >>> 2

    List<Tuple> res8 = jedis.bzmove("ready:{example}", "processing:{example}", SortedSetOption.MIN, 1, 3);
    System.out.println(res8); // >>> [[first,1.0], [second,2.0]]
    // STEP_END
    // REMOVE_START
    assertEquals(2, res7);
    assertEquals(2, res8.size());
    assertEquals("first", res8.get(0).getElement());
    jedis.del("ready:{example}", "processing:{example}");
    // REMOVE_END

    // HIDE_START
    jedis.close();
    // HIDE_END
  }
}
