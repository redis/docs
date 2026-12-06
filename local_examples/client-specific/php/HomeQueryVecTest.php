// EXAMPLE: home_query_vec
// STEP_START import
<?php

require 'vendor/autoload.php';

// TransformersPHP
use function Codewithkyrian\Transformers\Pipelines\pipeline;

// Redis client and Redis Search classes.
use Predis\Client;
use Predis\Command\Argument\Search\CreateArguments;
use Predis\Command\Argument\Search\SearchArguments;
use Predis\Command\Argument\Search\SchemaFields\TextField;
use Predis\Command\Argument\Search\SchemaFields\TagField;
use Predis\Command\Argument\Search\SchemaFields\VectorField;
// STEP_END

// STEP_START model
$extractor = pipeline('embeddings', 'Xenova/all-MiniLM-L6-v2');

$embed = function (string $text) use ($extractor): array {
    $emb = $extractor($text, pooling: 'mean')[0];
    $norm = sqrt(array_sum(array_map(fn($x) => $x * $x, $emb)));

    return array_map(fn($x) => $x / $norm, $emb);
};
// STEP_END

// STEP_START connect
 $client = new Predis\Client([
    'host' => 'localhost',
    'port' => 6379,
]);

try {
    $client->ftdropindex("vector_idx");
} catch (Exception $e){}
// STEP_END

// STEP_START create_index
$schema = [
    new TextField("content"),
    new TagField("genre"),
    new VectorField(
        "embedding",
        "HNSW",
        [
            "TYPE", "FLOAT32",
            "DIM", 384,
            "DISTANCE_METRIC", "L2"
        ]
    )   
];

$client->ftcreate("vector_idx", $schema,
    (new CreateArguments())
        ->on('HASH')
        ->prefix(["doc:"])
);
// STEP_END

// STEP_START add_data
$content = "That is a very happy person";
$emb = $embed($content);

$client->hmset("doc:0",[
    "content" => $content,
    "genre" => "persons",
    "embedding" => pack('g*', ...$emb)
]);

$content = "That is a happy dog";
$emb = $embed($content);

$client->hmset("doc:1",[
    "content" => $content,
    "genre" => "pets",
    "embedding" => pack('g*', ...$emb)
]);

$content = "Today is a sunny day";
$emb = $embed($content);

$client->hmset("doc:2",[
    "content" => $content,
    "genre" => "weather",
    "embedding" => pack('g*', ...$emb)
]);
// STEP_END

// REMOVE_START
if ($client->hget('doc:0', 'genre') !== 'persons') { throw new Exception('add_data failed'); }
// REMOVE_END

// STEP_START himport_data
$docs = [
    ["doc:0", "That is a very happy person", "persons"],
    ["doc:1", "That is a happy dog", "pets"],
    ["doc:2", "Today is a sunny day", "weather"],
];

$client->pipeline(function ($pipe) use ($docs, $embed) {
    $pipe->himport('PREPARE', "doc", ["content", "genre", "embedding"]);

    foreach ($docs as [$key, $content, $genre]) {
        $emb = $embed($content);

        $pipe->himport('SET', $key, "doc", [
            $content,
            $genre,
            pack('g*', ...$emb)
        ]);
    }
});
// STEP_END

// REMOVE_START
if ($client->hget('doc:2', 'genre') !== 'weather') { throw new Exception('himport_data failed'); }
// REMOVE_END

// STEP_START query
$queryText = "That is a happy person";
$queryEmb = $embed($queryText);

$result = $client->ftsearch(
    "vector_idx",
    '*=>[KNN 3 @embedding $vec AS vector_distance]',
    (new SearchArguments())
        ->addReturn(1, "vector_distance")
        ->dialect("2")
        ->params([
            "vec", pack('g*', ...$queryEmb)
        ])
        ->sortBy("vector_distance")
);

$numResults = $result[0];
echo "Number of results: $numResults" . PHP_EOL;
// >>> Number of results: 3

for ($i = 1; $i < ($numResults * 2 + 1); $i += 2) {
    $key = $result[$i];
    echo "Key: $key" . PHP_EOL;
    $fields = $result[$i + 1];
    echo "Field: {$fields[0]}, Value: {$fields[1]}" . PHP_EOL; 
}        
// >>> Key: doc:0
// >>> Field: vector_distance, Value: 0.133717402816
// >>> Key: doc:1
// >>> Field: vector_distance, Value: 0.621603608131
// >>> Key: doc:2
// >>> Field: vector_distance, Value: 1.46157670021
// STEP_END

// REMOVE_START
if ($numResults !== 3 || $result[1] !== 'doc:0') { throw new Exception('query failed'); }
// REMOVE_END

// STEP_START json_index
try {
    $client->ftdropindex("vector_json_idx");
} catch (Exception $e){}

$jsonSchema = [
    new TextField("$.content", "content"),
    new TagField("$.genre", "genre"),
    new VectorField(
        "$.embedding",
        "HNSW",
        [
            "TYPE", "FLOAT32",
            "DIM", 384,
            "DISTANCE_METRIC", "L2"
        ],
        "embedding",
    )   
];

$client->ftcreate("vector_json_idx", $jsonSchema,
    (new CreateArguments())
        ->on('JSON')
        ->prefix(["jdoc:"])
);
// STEP_END

// STEP_START json_data
$content = "That is a very happy person";
$emb = $embed($content);

$client->jsonset("jdoc:0", "$",
    json_encode(
        [
            "content" => $content,
            "genre" => "persons",
            "embedding" => $emb
        ],
        JSON_THROW_ON_ERROR
    )
);

$content = "That is a happy dog";
$emb = $embed($content);

$client->jsonset("jdoc:1","$", 
    json_encode(
        [
            "content" => $content,
            "genre" => "pets",
            "embedding" => $emb
        ],
        JSON_THROW_ON_ERROR
    )
);

$content = "Today is a sunny day";
$emb = $embed($content);

$client->jsonset("jdoc:2", "$",
    json_encode(
        [
            "content" => $content,
            "genre" => "weather",
            "embedding" => $emb
        ],
        JSON_THROW_ON_ERROR
    )
);
// STEP_END

// STEP_START json_query
$queryText = "That is a happy person";
$queryEmb = $embed($queryText);

$result = $client->ftsearch(
    "vector_json_idx",
    '*=>[KNN 3 @embedding $vec AS vector_distance]',
    (new SearchArguments())
        ->addReturn(1, "vector_distance")
        ->dialect("2")
        ->params([
            "vec", pack('g*', ...$queryEmb)
        ])
        ->sortBy("vector_distance")
);
// STEP_END

// REMOVE_START
if ($result[0] !== 3 || $result[1] !== 'jdoc:0') { throw new Exception('json_query failed'); }
$client->ftdropindex('vector_idx');
$client->ftdropindex('vector_json_idx');
$client->del('doc:0', 'doc:1', 'doc:2', 'jdoc:0', 'jdoc:1', 'jdoc:2');
// REMOVE_END
