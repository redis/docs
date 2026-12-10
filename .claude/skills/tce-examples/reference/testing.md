# Testing and evaluating TCE examples

Two environments and one Codex gate. Client identity for all of them comes from
`build/example-test-harness/clients.tsv`.

## Which environment

| | `--portable` (default) | `--fidelity` |
|---|---|---|
| Dependencies | self-bootstrapped into `work/`, **cached** | tracked manifests in `fidelity/`, reinstalled every run |
| Client repos | none needed | clones required (`bootstrap.sh`) |
| C# / PHP | local stubs (`dotnet/stubs.cs`) | the real `Doc.csproj` / real PHPUnit |
| Clients | 17 of the 18 in `clients.tsv` (no RedisVL) | 17 of the 18 (no RedisVL) |
| Speed | seconds once warm | minutes — full toolchain install per client |

**C (hiredis) is the one client portable mode cannot bootstrap.** Every other portable
runner installs its dependency into `work/` (`pip install redis`, `npm i redis`,
`gem install redis`); hiredis is a system C library, so `run_hiredis` compiles against
an existing install, searching `/usr/local`, `/opt/homebrew`, then `/usr` for
`include/hiredis/hiredis.h` and baking the library path in with `-rpath`. Where hiredis
is absent it reports `SKIP (hiredis headers not found ...)` rather than a compile-error
FAIL, so a green run on a box without it still says nothing about the C examples —
check for the SKIP rather than assuming coverage.

**A client whose `portable` column is `-` is filtered out of the run list entirely**
by `clients_for_mode()` — it gets no row at all, not a `SKIP`. The "no portable runner"
FAIL branch only fires if you name that client explicitly on the command line. So
"absent from the results table" and "passed" look identical when scanning output; count
the rows against `clients.tsv` if coverage matters. (RedisVL is the only such client
now.)

**Iterate in portable, confirm in fidelity.** Portable is the fast loop because `work/`
persists between runs. Fidelity is the pre-merge check: it runs the example the way the
client repo will, which is the only way to catch a failure caused by the real test base
class, the real dependency versions, or the real project layout.

```bash
redis-server --daemonize yes                       # scratch instance — the harness FLUSHes it
build/example-test-harness/run.sh cmds_hash                    # portable, all clients
build/example-test-harness/run.sh cmds_hash redis-py jedis     # portable, some clients
build/example-test-harness/run.sh --fidelity cmds_hash         # fidelity
build/example-test-harness/run.sh --list cmds_hash             # resolve sources only, no Redis
```

`--list` is the fastest way to answer "did it even find my file?" before blaming a toolchain.

## Setting up fidelity mode

```bash
build/example-test-harness/bootstrap.sh              # scaffold + clone/update client repos
build/example-test-harness/bootstrap.sh --no-clone   # scaffold only
build/example-test-harness/bootstrap.sh --check      # report gaps, change nothing
```

It materialises `tmp/clients/examples/` (gitignored) from `fidelity/` and generates each
client's `run.sh`. The wrappers are generated, not tracked, because they are one to three
lines each and differed only in the command — three different argument conventions between
them was what made the old environment impossible to drive. Re-run it any time; it's
idempotent.

`bootstrap.sh` ends with a toolchain report. A `MISSING` line there is why a client SKIPs.

## Why the Redis phase is serial

Several examples call `FLUSHALL`/`FLUSHDB`, and the harness flushes before each client, so
runs cannot share a Redis instance concurrently. Per-DB isolation doesn't help — `FLUSHALL`
crosses databases. Running each client against its own instance would mean rewriting the
connection string in the example under test, which defeats the point of testing what ships.

So the harness runs clients one at a time. **The parallelism in this workflow is in Phase 2
code generation, not test execution.** Portable mode's dependency cache is what makes the
iteration loop fast; fidelity mode reinstalls everything per client by design (see
"Teardown", below).

## Teardown

Every fidelity wrapper deletes its dependency cache on exit (`venv`, `node_modules`,
`target`, `vendor`, `Cargo.lock`, `.gems`). This is deliberate — it matches the hand-built
environment and guarantees no stale artifacts — but it means fidelity mode cannot be made
fast, and dependency/build work cannot be hoisted into a parallel phase. If fidelity runs
ever need to be quick, that's the trade to revisit first.

Portable mode caches in `work/` and does not tear down.

## Traps this harness now guards against

These are all real failures that produced green results before:

- **Surefire runs zero tests and exits 0.** The Java classes are named `*Example`, not
  `*Test`, so a `pom.xml` without `<include>**/*Example.java</include>` matches nothing and
  "passes". `fidelity/pom-lettuce-async.xml` and `pom-lettuce-reactive.xml` were both
  missing it. The generated Java wrapper now fails unless it sees `Tests run: [1-9]`.
- **A wrapper's exit code was the teardown's.** Every original wrapper ended with
  `rm -fr <deps>`, so the script exited 0 whatever the test did — a failing example reported
  success. The generated wrappers capture `rc` before teardown and `exit $rc`.
- **`dotnet test` matching no tests.** If the `[Fact]` doesn't survive outside a `REMOVE`
  block, the filter matches nothing. The generated C# wrapper treats
  `No test matches`/`No test is available` as failure.
- **Wrong-case example paths.** `cmds_*` sets use `local_examples/<set>/NRedisStack/` while
  `geoindex`, `search_quickstart`, and `time_series_tutorial` use `nredisstack/`. Both are
  tracked in git. On a case-insensitive filesystem (macOS default) a glob on the wrong
  spelling succeeds and yields a path that doesn't exist in git and fails on Linux CI, so
  resolution matches directory names with exact case.
- **One C# file counted as four clients.** Four `clients.tsv` rows share the `dotnet`
  runner. Only the primary row may claim a legacy path entry, or a single `.cs` file gets
  reported as four passing clients — and an NRedisStack-flavoured file gets credited to the
  SE.Redis tab.
- **`go test` replays cached passes.** An unchanged Go example rerun prints
  `ok ... (cached)` without connecting to Redis, so "run twice" proved nothing. Both Go
  runners pass `-count=1`.
- **A Go Example without `// Output:` never runs**, and still reports `ok`. The Output
  comment must be its own comment group: directly after `// STEP_END` it merges into
  that group and the Example is skipped (`no tests to run`). Leave a blank line before it.
- **Staged manifests are copied once.** Portable mode copies `pom-*.xml` into
  `work/<client>/pom.xml` only if it's absent; fidelity copies `fidelity/*` into
  `tmp/clients/examples/<client>/` only when `bootstrap.sh` runs. After changing a manifest,
  delete the `work/` copy or run `bootstrap.sh --no-clone`, and diff the staged file
  against the tracked one before trusting a result. go-redis is re-copied every run
  because the wrapper's `go mod tidy` rewrites it in place.

One trap it does **not** guard against: `cargo test` (Rust) and xunit (C#) capture stdout,
so their logs can't be compared with the `>>>` comments. For those clients, make the REMOVE
asserts cover every printed value — they are the only check the comments get.

Another it does not guard against: in a Lettuce reactive example, a nil reply (a failed
`SET ... NX`, a missing key) completes as an *empty* `Mono`, so a `doOnNext` assertion after it
is skipped and the step passes without checking anything. Make something emit — `.hasElement()`
or `.defaultIfEmpty(...)` — as the `cas_cad` and `setnx_xx` steps do.

## Known divergence: Java versions

| | jedis | lettuce-sync | lettuce-async / reactive |
|---|---|---|---|
| portable (`pom-*.xml`) | 8.0.2 | 6.5.5.RELEASE | 7.7.0.RELEASE |
| fidelity (`fidelity/pom-*.xml`) | 8.0.2 | 7.4.0.RELEASE | 7.7.0.RELEASE |

Jedis is reconciled at 8.0.2 in both modes (DOC-7213): every harness Jedis set passed in
both modes before and after the bump, once the examples moved off `JedisPooled` and
`new UnifiedJedis(String)`, which Jedis 8.0 removed. lettuce-sync is not yet reconciled. Settling on one
version per client requires running both Java toolchains against the search sets and the
Java-heavy command sets. Until that's done, **a Java example that passes in one mode may
fail in the other**, and that's information rather than a bug.

## Known gap: client pins older than new commands

The portable pins lag the newest commands. As of DOC-7172 (HIMPORT, Redis 8.10), these
portable pins predated the first release with the command: lettuce-core 6.5.5 in `pom-lettuce-sync.xml` (needs 7.7.0; the async and reactive poms are
already on 7.7.0), StackExchange.Redis 3.0.0 in `dotnet/harness.csproj` (needs 3.0.25),
the cached `npm i redis` 6.1.0 (needs 6.2.0), and ioredis 5.11.1 (needs 6.0.0) in `work/`.

The go-redis pin in `fidelity/go-redis.mod` was raised to v9.22.0 (`go 1.24`) in DOC-7197,
so it now supports HIMPORT. On a machine whose Go toolchain is older than 1.24, `run.sh`
reports every Go set as SKIP rather than running it.

A run against those pins fails with "method not found" or "unknown command", which looks
like an example bug but is a pin gap. Until the pins are raised (a separate change, because
raising them can break other sets), test such a set outside `run.sh`. Give each client a
scratch project pinned to its first supporting release, with its own throwaway
`redis:<version>` container on a spare port, and change the port only in the scratch copy.

## Run twice: state that survives a rerun

Some server-side state outlives the example that created it, so one green run proves less
than it seems. Compact hashes (`HIMPORT`, Redis 8.10) are the known case (DOC-7196):

- A compact hash returns its fields in a different order from the declared one (age, city,
  name, email for the search examples), so any print or assert of a whole hash or search
  document changes. Queries that `RETURN` named fields are unaffected.
- `HSET` on a key that's already a compact hash keeps it compact. An example that
  re-creates its keys without deleting them first passes on a clean server and fails on the
  second run.

Run any example that touches compact hashes **twice in a row against the same server**.
If the second run differs, add a hidden `REMOVE` delete of the keys after the connect step.
When an example rewrites identical values over existing keys, also run a copy with the
original write removed. Otherwise a stale index or cached value can produce the expected
output on its own.

**Prove an ordering fix on the wire, not in the output.** A SORTBY added to make
aggregation order deterministic can pass by luck: the server may already return groups
in the expected order. Check that the client actually sent it. Run `redis-cli MONITOR`
in a second terminal during the example (or `CONFIG SET slowlog-log-slower-than 0`, run,
then `SLOWLOG GET`), and confirm the FT.AGGREGATE line contains `SORTBY 2 @city ASC`.
Reset slowlog-log-slower-than afterwards.

## Coverage: client-specific query and vector sets

`legacy_src_path()` maps the queryjson sets (`py_home_json`, `js_home_query`,
`go_home_json`, `java_home_json`, `lettuce_home_json`, `cs_home_json`, `php_home_json`,
`ruby_home_json`) and the vector sets (`home_query_vec`, `ruby_home_query_vec`,
`home_vecsets`). The Jedis vector files are main programs, not JUnit tests, so Jedis runs
only `java_home_json`.

The vector sets download an embedding model, so they run only with `--with-models`:

    build/example-test-harness/run.sh --with-models home_query_vec

Without the flag they SKIP with that reason. Portable runners install sentence-transformers,
@xenova/transformers or informers on demand; Go uses the hugot v0.7.7 pin and Lettuce the
DJL deps in its poms. In fidelity, only go-redis and Lettuce run them.

.NET and PHP vecsearch keep their code inline on the page, and the C# and PHP
`home_vecsets` files are top-level scripts with no test class. All of them stay
scratch-only: test them in a scratch project, not through `run.sh`.

## Codex evaluation (Phase 4)

An independent reviewer with fresh context. It catches what the harness structurally cannot:
the harness proves the code *runs*, not that it's the right code. Wrong `>>>` output
comments, drifted step names, an API the docs shouldn't showcase, a C# file in the wrong
flavour, scaffolding that leaks into the rendered page — all of these pass tests.

The binary ships inside the ChatGPT desktop app and is **not on `PATH`**:

```bash
CODEX="$(command -v codex || echo /Applications/ChatGPT.app/Contents/Resources/codex)"
```

This makes the gate macOS-and-desktop-app dependent, which is why it's a local pre-merge
step rather than CI.

One invocation per client, in parallel (these are read-only, so they don't contend):

```bash
SKILL=.claude/skills/tce-examples
"$CODEX" exec \
  --cd "$PWD" \
  --sandbox read-only \
  --output-schema "$SKILL/schema/codex-verdict.json" \
  -o "$TMPDIR/verdict-$CLIENT.json" \
  "Review the TCE example at $FILE for the $CLIENT client.

   Reference implementation (the spec): $REFERENCE
   Step names, exactly: $STEPS
   Client API signatures: data/command-api-mapping/$COMMAND.json
   Per-client conventions: $SKILL/assets/$ASSETS/*_TEST_PATTERNS.md

   Check, in priority order:
   1. Do the '>>> ' output comments match what this client actually returns, including
      type and formatting? (Tests passing does not prove this.)
   2. Are step names identical to the reference, spelled the same way?
   3. Are the method signatures the ones in the API mapping?
   4. Would any scaffolding, assertion, banner comment, or REMOVE/HIDE content reach the
      rendered page?
   5. For C#: does the presence or absence of 'using NRedisStack' match the intended tab?

   Report only actionable defects in this file. Do not restate what is correct." \
  < /dev/null
```

Three things go wrong with this invocation:

- **Without `< /dev/null` it hangs.** `codex exec` waits on stdin ("Reading additional
  input from stdin...") and never starts the review, even though the prompt is passed as an
  argument.
- **"Selected model is at capacity" exits 1 with no verdict file.** It's transient; retry
  that client. A missing verdict file means the gate wasn't run, not that the file is clean.
- **The schema holds one client's verdict.** A single prompt covering several files returns
  findings for only one of them, so keep to one invocation per client.

Codex writes outside the command sandbox, so run it unsandboxed. If you do, `$TMPDIR` is the
real system temp directory, not the sandbox's, so read the verdicts from where that
invocation wrote them.

`--output-schema` forces schema-valid JSON, so the orchestrator can gate on it without
parsing prose. Read `.codex/skills/claude-review/references/tce-review-patterns.md` for the
recurring defect classes; it's a map of where to look, not evidence.

**Gate:** no unresolved `severity: "high"`. Verify every finding against the current file
before acting on it — a parallel agent may already have fixed it.

**A high finding can be rejected, with evidence.** DOC-7421 rejected three: the page transcript
asked for a 60000 ms minimum idle time that no script can reach, and for a `XAUTOCLAIM` result
that Redis cannot return (a probe showed it). A rejection needs a probe or a source line, not an
opinion. Put each rejection in the prompt for the second pass, so Codex doesn't raise it again,
and say in the PR that the first pass raised it. Run the second pass on every file you changed,
because fixes made from a review are the likeliest place for a new mistake.

A run takes minutes. Launch one per set in the background, write each verdict to its own file,
and read them when all have finished. zsh does not split an unquoted variable, so a loop over
`"name value"` pairs needs `${=var}` or separate variables.

## Render check (Phase 6 gate)

Build every page except `develop/clients`, which fails for reasons unrelated to examples:

```bash
HUGO_IGNOREFILES='["/vendor/","/node_modules/","/target/","/bin/","/obj/","/__pycache__/","/models/","/\\.transformers-cache/","AGENTS\\.md$","CLAUDE\\.md$","CLAUDE\\.local\\.md$","content/develop/clients/.*"]' \
  hugo --destination /tmp/pub<NNNN>          # about four minutes
```

- **The environment variable replaces the whole `ignoreFiles` list in `config.toml`.** Repeat
  the list and add the `develop/clients` pattern, or Hugo parses `AGENTS.md` as a page and
  fails on its `redis-cli` shortcode.
- **Don't pass `--quiet`.** A failing build then exits 1 with no message.
- **Panels are `id="panel_<clientId>_<set>-step<step>"`.** Count them against the `step=`
  values on the page, skipping examples whose `lang_filter` leaves the client out.
- **Test the visible view, not the whole panel.** Each panel holds a `step-code-view` div with
  the code a reader sees, plus a `<template id="tce-fullsrc-...">` with the full file. The
  template legitimately contains the `HIDE`n imports and connection. Search the visible view
  for `HIDE_`, `REMOVE_`, `assert`, `new <Client>(` and test-only helpers, and the template for
  `REMOVE_` and `assert.`.
- A visible `DEL` is fine when the page's `redis-cli` transcript shows the same `DEL`.
