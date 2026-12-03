// EXAMPLE: cmds_zmove
// HIDE_START
package io.redis.examples;

import redis.clients.jedis.RedisClient;
import redis.clients.jedis.args.SortedSetOption;
import redis.clients.jedis.params.ZMoveMemberParams;
import redis.clients.jedis.resps.Tuple;
// HIDE_END

// REMOVE_START
import org.junit.jupiter.api.Test;
import java.util.HashMap;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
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

    // STEP_START zmove_byscore
    // REMOVE_START
    jedis.del("bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002");
    // REMOVE_END
    long res9 = jedis.zadd("bookmarks:{user:42}", new HashMap<String, Double>() {{
      put("bookmark:a", 1699999998d);
      put("bookmark:b", 1699999999d);
      put("bookmark:c", 1700000000d);
    }});
    System.out.println(res9); // >>> 3

    List<Tuple> res10 = jedis.zmoveByScore("bookmarks:{user:42}", "batch:{user:42}:001", "-inf", "(1700000000", 500);
    System.out.println(res10); // >>> [[bookmark:a,1.699999998E9], [bookmark:b,1.699999999E9]]

    List<Tuple> res11 = jedis.zrangeWithScores("bookmarks:{user:42}", 0, -1);
    System.out.println(res11); // >>> [[bookmark:c,1.7E9]]

    List<Tuple> res12 = jedis.zmoveByScore("bookmarks:{user:42}", "batch:{user:42}:002", "-inf", "(1700000000", 500);
    System.out.println(res12); // >>> null
    // STEP_END
    // REMOVE_START
    assertEquals(3, res9);
    assertEquals(2, res10.size());
    assertEquals("bookmark:a", res10.get(0).getElement());
    assertEquals(1, res11.size());
    assertNull(res12);
    jedis.del("bookmarks:{user:42}", "batch:{user:42}:001", "batch:{user:42}:002");
    // REMOVE_END

    // STEP_START zmovemember
    // REMOVE_START
    jedis.del("source:{example}", "destination:{example}");
    // REMOVE_END
    long res13 = jedis.zadd("source:{example}", new HashMap<String, Double>() {{
      put("one", 1d);
      put("two", 2d);
    }});
    System.out.println(res13); // >>> 2

    long res14 = jedis.zadd("destination:{example}", new HashMap<String, Double>() {{
      put("two", 99d);
      put("retained", 100d);
    }});
    System.out.println(res14); // >>> 2

    List<Tuple> res15 = jedis.zmovemember("source:{example}", "destination:{example}", "missing", "two", "two");
    System.out.println(res15); // >>> [[two,2.0]]

    List<Tuple> res16 = jedis.zrangeWithScores("source:{example}", 0, -1);
    System.out.println(res16); // >>> [[one,1.0]]

    List<Tuple> res17 = jedis.zrangeWithScores("destination:{example}", 0, -1);
    System.out.println(res17); // >>> [[two,2.0], [retained,100.0]]
    // STEP_END
    // REMOVE_START
    assertEquals(2, res13);
    assertEquals(2, res14);
    assertEquals(1, res15.size());
    assertEquals("two", res15.get(0).getElement());
    assertEquals(1, res16.size());
    assertEquals(2, res17.size());
    jedis.del("source:{example}", "destination:{example}");
    // REMOVE_END

    // STEP_START zmovemember_cond
    // REMOVE_START
    jedis.del("source:{conditional}", "destination:{conditional}");
    // REMOVE_END
    long res18 = jedis.zadd("source:{conditional}", new HashMap<String, Double>() {{
      put("existing", 1d);
      put("new", 2d);
    }});
    System.out.println(res18); // >>> 2

    long res19 = jedis.zadd("destination:{conditional}", new HashMap<String, Double>() {{
      put("existing", 99d);
    }});
    System.out.println(res19); // >>> 1

    List<Tuple> res20 = jedis.zmovemember("source:{conditional}", "destination:{conditional}",
        ZMoveMemberParams.zMoveMemberParams().nx(), "existing", "new");
    System.out.println(res20); // >>> [[new,2.0]]

    Double res21 = jedis.zscore("source:{conditional}", "existing");
    System.out.println(res21); // >>> 1.0

    Tuple res22 = jedis.zmovemember("source:{conditional}", "destination:{conditional}",
        ZMoveMemberParams.zMoveMemberParams().xx(), "existing");
    System.out.println(res22); // >>> [existing,1.0]

    List<Tuple> res23 = jedis.zrangeWithScores("destination:{conditional}", 0, -1);
    System.out.println(res23); // >>> [[existing,1.0], [new,2.0]]
    // STEP_END
    // REMOVE_START
    assertEquals(2, res18);
    assertEquals(1, res19);
    assertEquals(1, res20.size());
    assertEquals("new", res20.get(0).getElement());
    assertEquals(1.0, res21);
    assertEquals("existing", res22.getElement());
    assertEquals(2, res23.size());
    jedis.del("source:{conditional}", "destination:{conditional}");
    // REMOVE_END

    // HIDE_START
    jedis.close();
    // HIDE_END
  }
}
