// EXAMPLE: hnsw_sq8
<?php
// HIDE_START
require 'vendor/autoload.php';

use Predis\Client;
use Predis\Command\Argument\Search\CreateArguments;
use Predis\Command\Argument\Search\SchemaFields\VectorField;

$client = new Client([
    'host' => 'localhost',
    'port' => 6379,
]);
// HIDE_END

// REMOVE_START
try {
    $client->ftdropindex("sq8_idx");
} catch (Exception $e) {}
// REMOVE_END

// STEP_START hnsw_sq8
$schema = [
    new VectorField(
        "embedding",
        "HNSW",
        [
            "TYPE", "FLOAT32",
            "DIM", 4,
            "DISTANCE_METRIC", "COSINE",
            "COMPRESSION", "SQ8",
            "TRAINING_THRESHOLD", 1024
        ]
    )
];

$res = $client->ftcreate("sq8_idx", $schema,
    (new CreateArguments())
        ->on('HASH')
        ->prefix(["sq8:"])
);
echo $res, PHP_EOL;
// >>> OK

// FT.INFO returns a flat list of names and values.
$info = $client->ftinfo("sq8_idx");
$field = $info[array_search("attributes", $info) + 1][0];
echo $field[array_search("compression", $field) + 1], PHP_EOL;
// >>> SQ8
echo $field[array_search("training_threshold", $field) + 1], PHP_EOL;
// >>> 1024
// STEP_END

// REMOVE_START
if ((string) $res !== 'OK' || $field[array_search("compression", $field) + 1] !== 'SQ8') {
    throw new Exception('hnsw_sq8 failed');
}
$client->ftdropindex("sq8_idx");
// REMOVE_END
