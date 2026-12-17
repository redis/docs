# EXAMPLE: hnsw_sq8
# HIDE_START
require 'redis'

# A short alias for the Search namespace to keep the code below readable.
Search = Redis::Commands::Search

r = Redis.new
# HIDE_END

# REMOVE_START
def assert_equal(expected, actual)
  raise "Expected #{expected.inspect}, got #{actual.inspect}" unless actual == expected
end

begin
  r.ft_dropindex('sq8_idx')
rescue Redis::CommandError
  # The index doesn't exist yet.
end
# REMOVE_END

# STEP_START hnsw_sq8
schema = Search::Schema.build do
  vector_field 'embedding', 'HNSW',
               type: 'FLOAT32', dim: 4, distance_metric: 'COSINE',
               compression: 'SQ8', training_threshold: 1024
end

definition = Search::IndexDefinition.new(
  prefix: ['sq8:'],
  index_type: Search::IndexType::HASH
)

index = r.create_index('sq8_idx', schema, definition: definition)
puts index.name # >>> sq8_idx

field = index.info['attributes'][0]
puts field['compression'] # >>> SQ8
puts field['training_threshold'] # >>> 1024
# STEP_END

# REMOVE_START
assert_equal('sq8_idx', index.name)
assert_equal('SQ8', field['compression'])
assert_equal(1024, field['training_threshold'])
r.ft_dropindex('sq8_idx')
r.close
# REMOVE_END
