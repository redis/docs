#!/usr/bin/env python3
"""Sync RedisVL upstream documentation into the Hugo content tree.

Pure-Python replacement for the bash blocks in
.github/workflows/redisvl_docs_sync.yaml. Drives the per-version pipeline
(clone -> install -> sphinx-build -> markdown massage -> copy into
content/develop/ai/redisvl). CI orchestration (matrix, PR creation) stays in
YAML.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tomllib
import unicodedata
from glob import glob
from pathlib import Path

from packaging.version import Version

REPO_URL = "https://github.com/redis/redis-vl-python"
DEFAULT_REPO_DIR = Path("redis-vl-python")
STAGING_DIR = Path("redis_vl_hugo")
CONTENT_BASE = Path("content/develop/ai/redisvl")
STATIC_BASE = Path("static/images/redisvl")
BUILD_HELPER_DIR = Path(__file__).resolve().parent

LINKTITLE_KEEP_CASE = {"RedisVL", "API", "CLI", "LLMs", "JSON"}
TITLE_WEIGHTS = {
    "Overview": 3, "Concepts": 3, "User Guides": 4, "Guides": 4,
    "RedisVL API": 5, "Installation": 1, "Getting Started": 2,
    "How-To Guides": 3, "Use Cases": 5,
}

# Per-version dependency pins. docs.redisvl.com built each release with the
# redis-py / pydantic that were current at release time, and a few docstrings
# (notably `Query.scorer`'s "Since Redis 8.0" line, introduced in redis-py
# 6.0.0b1) drift across the boundary. Each table is a list of
# (predicate, pin_spec) pairs evaluated in order; the first match wins. The
# trailing catch-all guards against a future redisvl release silently picking
# up an arbitrary host-resolved version.
REDIS_PY_PINS = [
    # v0.6.x: redis-py 5.x — Query.scorer docstring lacks the "Since Redis 8.0"
    # line (added in redis-py 6.0.0b1) and AggregateRequest.load takes
    # `*fields: List[str]`.
    (lambda v: v < Version("0.7.0"),   "redis>=5.3,<6"),
    # v0.7.0 – v0.10.x: redis-py 6.0 – 6.3 — has "Since Redis 8.0", but
    # AggregateRequest.load still takes `*fields: List[str]` (the signature
    # changed to `*fields: str` in redis-py 6.4.0).
    (lambda v: v < Version("0.11.0"),  "redis>=6.0,<6.4"),
    # v0.11.0 – v0.13.0: redis-py 6.4 – 6.x — `*fields: str`, but Query.expander
    # docstring still reads "Add a expander field" and Query.in_order uses
    # "i.e." (both wording fixes landed in redis-py 7.0.0b1).
    (lambda v: v < Version("0.13.2"),  "redis>=6.4,<7"),
    # v0.13.2+: redis-py 7.x — wording fixes ("Add an expander", "i.e.,") plus
    # the post-6.4 signature.
    (lambda v: True,                   "redis>=7,<8"),
]
PYDANTIC_PINS = [
    # Probe across v0.6.0 – v0.18.0 showed a single window matches what
    # docs.redisvl.com was generated with: pydantic>=2.10 hides `model_fields`
    # from sphinx-autodoc, >=2.8 produces the `model_post_init(context, /)`
    # positional-only signature, and <2.13 keeps the British "initialise"
    # docstring on `init_private_attributes`.
    (lambda v: True, "pydantic>=2.10,<2.13"),
]


def _resolve_pin(version: str, table: list) -> str:
    """Look up the first matching pin spec for `version` in `table`.

    Raises ValueError if no row matches (the table should always have a
    trailing catch-all)."""
    parsed = Version(version)
    for predicate, pin in table:
        if predicate(parsed):
            return pin
    raise ValueError(f"no pin matches redisvl version {version!r}")


def run(cmd, *, cwd=None, check=True, env=None, capture=False):
    """Thin wrapper around subprocess.run with consistent logging."""
    printable = " ".join(str(c) for c in cmd)
    where = f" (in {cwd})" if cwd else ""
    print(f"  $ {printable}{where}", flush=True)
    return subprocess.run(
        cmd, cwd=cwd, check=check, env=env,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
        text=True,
    )


def discover_extras(repo_dir: Path) -> list[str]:
    """Return every key under [project.optional-dependencies] in the upstream
    pyproject.toml.

    redisvl eagerly imports every vectorizer (including the bedrock one,
    which needs botocore) from `redisvl.utils.vectorize.__init__`. Without
    those optional dependencies present, autodoc fails to import the module
    and silently drops every class downstream of it. docs.redisvl.com side-
    steps this by installing all extras (`uv sync --all-extras`); we do the
    same here so the rendered API matches.
    """
    pyproject = repo_dir / "pyproject.toml"
    if not pyproject.exists():
        return []
    data = tomllib.loads(pyproject.read_text(encoding="utf-8"))
    extras = data.get("project", {}).get("optional-dependencies", {})
    return sorted(extras.keys())


def ensure_repo(repo_dir: Path, version: str) -> None:
    """Clone the redis-vl-python repo if missing and check out the requested tag."""
    if not repo_dir.exists():
        run(["git", "clone", REPO_URL, str(repo_dir)])
    run(["git", "fetch", "--tags", "--force"], cwd=repo_dir)
    run(["git", "reset", "--hard"], cwd=repo_dir)
    run(["git", "clean", "-fdx"], cwd=repo_dir)
    for ref in (f"tags/{version}", f"tags/v{version}"):
        try:
            run(["git", "checkout", ref], cwd=repo_dir)
            return
        except subprocess.CalledProcessError:
            continue
    raise SystemExit(f"Could not check out {version} (tried tags/{version} and tags/v{version})")


def strip_empty_markdown_cells(repo_dir: Path) -> None:
    """Drop bare-heading markdown cells that crash sphinx_markdown_builder."""
    pattern = re.compile(r"^\s*#+\s*$")
    for nb_path in repo_dir.glob("docs/**/*.ipynb"):
        try:
            data = json.loads(nb_path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue
        cells = data.get("cells")
        if not isinstance(cells, list):
            continue
        new_cells = []
        for cell in cells:
            if cell.get("cell_type") == "markdown":
                src = cell.get("source", "")
                joined = "".join(src) if isinstance(src, list) else str(src)
                if pattern.match(joined):
                    continue
            new_cells.append(cell)
        if len(new_cells) != len(cells):
            data["cells"] = new_cells
            nb_path.write_text(json.dumps(data), encoding="utf-8")


# A plain alphabetic token (no markdown/RST specials) so sphinx renders it as an
# ordinary paragraph and it survives flattening as a standalone line we can find.
_ADMONITION_SENTINEL = "REDISVLADMONITIONEND"
_RST_ADMONITION_RE = re.compile(
    r"^([ \t]*)\.\.[ \t]+"
    r"(note|warning|tip|important|caution|danger|attention|hint|error|seealso)::",
)


def mark_rst_admonitions(repo_dir: Path) -> None:
    """Append a sentinel paragraph to the end of every hand-authored .rst
    admonition body, so the post-sphinx markdown carries an explicit end marker.

    sphinx_markdown_builder flattens `.. note::`/`.. warning::`/... into a bare
    `#### TITLE` heading with the body de-indented to column 0, discarding the
    admonition's extent. For multi-block bodies (lists, code-blocks, several
    paragraphs) that loses everything after the first paragraph. The body extent
    is unambiguous in the .rst source (everything indented under the directive),
    so we compute it here and drop a unique sentinel as the last body line. After
    sphinx flattens, that sentinel marks the true end of the box for
    `_convert_sentinel_boxes`. Docstring-origin admonitions live in .py and get
    no sentinel, so they fall through to the first-paragraph `_SPHINX_BOX`.
    """
    for rst_path in repo_dir.glob("docs/**/*.rst"):
        try:
            lines = rst_path.read_text(encoding="utf-8").splitlines()
        except (UnicodeDecodeError, OSError):
            continue
        out: list[str] = []
        i, n = 0, len(lines)
        changed = False
        while i < n:
            m = _RST_ADMONITION_RE.match(lines[i])
            if not m:
                out.append(lines[i])
                i += 1
                continue
            directive_indent = len(m.group(1))
            out.append(lines[i])
            i += 1
            # The body is the run of lines indented past the directive (blank
            # lines belong to it too); it ends at the first line indented no
            # further than the directive itself.
            body_indent = None
            last_nonblank = -1
            j = i
            while j < n:
                stripped = lines[j].strip()
                if stripped:
                    indent = len(lines[j]) - len(lines[j].lstrip())
                    if indent <= directive_indent:
                        break
                    if body_indent is None:
                        body_indent = indent
                    last_nonblank = j
                j += 1
            if last_nonblank < i or body_indent is None:
                continue  # inline-arg or empty body: nothing to bound
            out.extend(lines[i:last_nonblank + 1])
            out.append("")
            out.append(" " * body_indent + _ADMONITION_SENTINEL)
            out.extend(lines[last_nonblank + 1:j])
            i = j
            changed = True
        if changed:
            rst_path.write_text("\n".join(out) + "\n", encoding="utf-8")


_MYST_FENCE_DIRECTIVE_RE = re.compile(
    r"^(myst_fence_as_directive\s*=\s*)(\[[^\]]*\])", re.MULTILINE)


def preserve_mermaid_fences(repo_dir: Path) -> None:
    """Keep ```mermaid fences as plain code blocks so they survive into Hugo.

    Upstream conf.py (since v0.21.0) sets `myst_fence_as_directive = ["mermaid"]`,
    routing ```mermaid blocks to the sphinxcontrib.mermaid directive.
    sphinx_markdown_builder has no translator for the resulting mermaid node, so
    it drops it with an "unknown node type: <mermaid>" warning and the diagrams
    vanish from the generated markdown. The Hugo site renders ```mermaid code
    fences natively (layouts/_default/_markup/render-codeblock-mermaid.html), so
    we strip "mermaid" from the directive list and let the fence pass through as
    an ordinary code block. sphinxcontrib.mermaid stays installed (conf.py still
    imports it in `extensions`); it is simply no longer invoked for these fences.
    """
    conf = repo_dir / "docs/conf.py"
    if not conf.exists():
        return
    text = conf.read_text(encoding="utf-8")

    def repl(m: re.Match) -> str:
        items = re.findall(r"""["']([^"']+)["']""", m.group(2))
        kept = [i for i in items if i != "mermaid"]
        return m.group(1) + "[" + ", ".join(f'"{i}"' for i in kept) + "]"

    new_text = _MYST_FENCE_DIRECTIVE_RE.sub(repl, text)
    if new_text != text:
        conf.write_text(new_text, encoding="utf-8")


def sphinx_build(repo_dir: Path, build_dir: Path) -> None:
    if build_dir.exists():
        shutil.rmtree(build_dir)
    run(["sphinx-build", "-M", "markdown", str(repo_dir / "docs"), str(build_dir)])


def rsync_dir(src: Path, dest: Path, *, exclude=()) -> None:
    """Mirror rsync -a behaviour: copy file tree, optionally excluding names."""
    if not src.exists():
        return
    dest.mkdir(parents=True, exist_ok=True)
    for root, _, files in os.walk(src):
        rel = Path(root).relative_to(src)
        out_dir = dest / rel
        out_dir.mkdir(parents=True, exist_ok=True)
        for name in files:
            if name in exclude:
                continue
            shutil.copy2(Path(root) / name, out_dir / name)


def stage_markdown(repo_dir: Path, build_dir: Path, staging: Path) -> None:
    """Build the redis_vl_hugo staging tree out of the sphinx markdown output."""
    if staging.exists():
        shutil.rmtree(staging)
    (staging / "user_guide").mkdir(parents=True)
    (staging / "api").mkdir(parents=True)
    if (repo_dir / "docs/overview").exists():
        (staging / "overview").mkdir(parents=True)
    if (repo_dir / "docs/concepts").exists():
        (staging / "concepts").mkdir(parents=True)

    # Convert user_guide notebooks to markdown via jupyter nbconvert.
    nb_dir = build_dir / "jupyter_execute/user_guide"
    if nb_dir.is_dir():
        notebooks = sorted(nb_dir.glob("*.ipynb"))
        if notebooks:
            cmd = ["jupyter", "nbconvert", "--to", "markdown",
                   "--output-dir", str(staging / "user_guide")]
            cmd.extend(str(p) for p in notebooks)
            run(cmd, check=False)
    cli_nb = build_dir / "jupyter_execute/overview/cli.ipynb"
    if cli_nb.exists():
        run(["jupyter", "nbconvert", "--to", "markdown",
             "--output-dir", str(staging / "overview"), str(cli_nb)], check=False)

    md_root = build_dir / "markdown"
    rsync_dir(md_root / "api", staging / "api", exclude={"index.md"})
    overview_install = md_root / "overview/installation.md"
    if overview_install.exists():
        shutil.copy2(overview_install, staging / "overview/installation.md")
    ug_install = md_root / "user_guide/installation.md"
    if ug_install.exists():
        shutil.copy2(ug_install, staging / "user_guide/installation.md")
    if (md_root / "concepts").is_dir():
        rsync_dir(md_root / "concepts", staging / "concepts", exclude={"index.md"})
    if (md_root / "user_guide/how_to_guides").is_dir():
        rsync_dir(md_root / "user_guide/how_to_guides",
                  staging / "user_guide/how_to_guides", exclude={"index.md"})
    if (md_root / "user_guide/use_cases").is_dir():
        rsync_dir(md_root / "user_guide/use_cases",
                  staging / "user_guide/use_cases", exclude={"index.md"})




def move_numbered_user_guides(staging: Path, repo_dir: Path) -> list[str]:
    """Move 02_*.md, 03_*.md, ... from user_guide/ into user_guide/how_to_guides/.

    01_getting_started.md stays at the top level. Returns the list of moved
    slugs (without the numeric prefix) for later relref rewriting.

    No-op for legacy versions (v0.6.0 – v0.14.0) whose upstream layout has
    no `docs/user_guide/how_to_guides/` directory: those releases keep a
    flat `user_guide/` and `rename_strip_numbers()` strips the NN_ prefix
    in place.
    """
    if not (repo_dir / "docs/user_guide/how_to_guides").is_dir():
        return []
    user_guide = staging / "user_guide"
    how_to = user_guide / "how_to_guides"
    how_to.mkdir(parents=True, exist_ok=True)
    moved_slugs: list[str] = []
    for path in sorted(user_guide.glob("[0-9][0-9]_*.md")):
        if path.name == "01_getting_started.md":
            continue
        dest = how_to / path.name
        shutil.move(str(path), dest)
        # File moved one level deeper into how_to_guides/. Two link fix-ups:
        #   - bump '../' to '../../' (old top-level relative links now sit one
        #     directory deeper), and
        #   - drop the now-redundant 'how_to_guides/' prefix on links that
        #     reached down into this same subdirectory from the old top-level
        #     location; those targets are siblings now. The '../' bump runs
        #     first so a '../how_to_guides/' link becomes '../../how_to_guides/'
        #     (correct) rather than being mistaken for a same-dir prefix.
        text = dest.read_text(encoding="utf-8")
        text = text.replace("](../", "](../../")
        text = text.replace("](how_to_guides/", "](")
        dest.write_text(text, encoding="utf-8")
        slug = re.sub(r"^[0-9][0-9]_", "", path.name[:-3])
        moved_slugs.append(slug)
    return moved_slugs


def lowercase_link_title(title: str) -> str:
    """Return title with non-first words lowercased except for known acronyms."""
    parts = title.split()
    if len(parts) <= 1:
        return title
    out = [parts[0]]
    for word in parts[1:]:
        if word in LINKTITLE_KEEP_CASE:
            out.append(word)
        else:
            out.append(word.lower())
    return " ".join(out)


def compute_alias(src: Path) -> str:
    """Mirror bash: ./redis_vl_hugo/foo/bar.md -> /integrate/redisvl/foo/bar.

    _index suffix is stripped so /integrate/redisvl/foo (not /foo/_index).
    """
    rel = src.as_posix()
    rel = re.sub(r"^\.?/?redis_vl_hugo/", "/integrate/redisvl/", rel)
    rel = re.sub(r"\.md$", "", rel)
    rel = re.sub(r"/_index$", "", rel)
    return rel


def yaml_quote(value: str) -> str:
    """Double-quote a scalar for YAML frontmatter when it needs it.

    Plain YAML scalars cannot contain a colon followed by a space (and a few
    other indicators), so titles like "Migrate an Index: ..." must be quoted.

    Curly double quotes are normalized to ASCII up front so the value emitted
    here is already in the form the later normalize_unicode_quotes pass would
    produce. Otherwise that pass would rewrite a curly quote inside a quoted
    scalar into an unescaped ASCII ", terminating the string early and
    corrupting title/linkTitle.
    """
    value = value.replace("\u201c", '"').replace("\u201d", '"')
    needs_quote = (
        ": " in value
        or '"' in value
        or value.endswith(":")
        or value != value.strip()
        or value[:1] in "#&*!|>'\"%@`-?:,[]{}"
    )
    if not needs_quote:
        return value
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def compute_weight(src: Path, title: str) -> str | None:
    """Apply title-based override; otherwise prefix-from-filename (NN_*)."""
    if title in TITLE_WEIGHTS:
        return str(TITLE_WEIGHTS[title])
    m = re.match(r"^([0-9][0-9])_(.+)", src.name)
    if m:
        return m.group(1)
    return None


def format_page(src: Path, *, is_latest: bool) -> None:
    """Inject Hugo frontmatter and rewrite the body the way the bash format() does."""
    text = src.read_text(encoding="utf-8")
    lines = text.splitlines()
    if not lines:
        return
    title = lines[0].lstrip()
    if title.startswith("# "):
        title = title[2:]
    elif title.startswith("#"):
        title = title.lstrip("#").lstrip()
    link_title = lowercase_link_title(title)
    alias = compute_alias(src)
    is_index = src.name == "_index.md"

    fm = ["---", f"linkTitle: {yaml_quote(link_title)}", f"title: {yaml_quote(title)}"]
    if is_latest:
        fm.extend(["aliases:", f"- {alias}"])
    weight = compute_weight(src, title)
    if weight is not None:
        fm.append(f"weight: {weight}")
    if is_index:
        fm.append("hideListLinks: true")
    fm.append("---")
    fm.append("")

    body_lines = lines[1:]
    if is_index:
        # _index.md files: drop the title heading line. Bash uses sed without /g,
        # so only the first occurrence per line is removed.
        marker = f"# {title}"
        body_lines = [line.replace(marker, "", 1) for line in body_lines]
    src.write_text("\n".join(fm + body_lines) + "\n", encoding="utf-8")


_ANSI_RE = re.compile(r"\x1b\[[0-9;]*m")
_BLOCKQUOTE_RE = re.compile(r"^> *", re.MULTILINE)
_DOCS_REDISVL_DEEP = re.compile(
    r"https://docs\.redisvl\.com/en/latest/.+/([^_]+).+\.html(#[^)]+)"
)
_DOCS_REDISVL_SHALLOW = re.compile(r"https://docs\.redisvl\.com/en/latest/(.+)\.html")
_LINK_WITH_PATH = re.compile(r"\]\(([^)]*/)([0-9]+_)?([^/)]+)\.(?:md|ipynb|rst)\)")
_LINK_BARE = re.compile(r"\]\((?:[0-9]+_)?([^/)]+)\.(?:md|ipynb|rst)\)")
_IMAGE_STATIC = re.compile(r"!\[([^]]*)\]\(_static/([^)]+)\)")
_BROKEN_API_CLI_LINK = re.compile(
    r'\[([^\]]+)\]\(\{\{<\s*relref\s+"(?:\.\./)?api/cli"\s*>\}\}\)'
)
# MyST/Sphinx admonition directives (```{warning} ... ```) survive nbconvert as
# fenced blocks whose `{name}` info string Hugo's goldmark tries to parse as
# Markdown attributes, breaking the build. Convert them to the site's
# `> [!NOTE]` alert blockquotes (layouts/_default/_markup/render-blockquote.html)
# instead.
_MYST_ADMONITION = re.compile(
    r"^(`{3,})\{(note|warning|tip|important|caution|danger|attention|hint|error)\}"
    r"[^\n]*\n(.*?)\n\1[ \t]*$",
    re.DOTALL | re.MULTILINE,
)
_ADMONITION_ALERT = {
    "note": "note", "important": "note",
    "warning": "warning", "caution": "warning", "danger": "warning",
    "attention": "warning", "error": "warning",
    "tip": "tip", "hint": "tip",
}


def _alert_blockquote(indent: str, kind: str, body: list[str]) -> list[str]:
    """Render an admonition as a `> [!KIND]` alert blockquote.

    The `> ` marker goes after `indent`, so an admonition nested in a list item
    stays inside it. Body lines carry that indent already; it's moved in front
    of the marker rather than doubled. A blank body line becomes a bare `>` so
    the blockquote doesn't end there.
    """
    out = [f"{indent}> [!{kind.upper()}]"]
    for line in body:
        if line.startswith(indent):
            line = line[len(indent):]
        out.append(f"{indent}> {line}" if line.strip() else f"{indent}>")
    return out


def _myst_admonition_repl(m: re.Match) -> str:
    kind = _ADMONITION_ALERT[m.group(2)]
    return "\n".join(_alert_blockquote("", kind, m.group(3).split("\n")))


# Non-notebook (.rst) pages are rendered by sphinx_markdown_builder, which turns
# admonitions (.. warning::, .. note::, ...) into a "#### TITLE" heading rather
# than a fenced directive. That output loses the admonition's extent.
#
# Admonitions are handled in two stages. Hand-authored .rst admonitions are
# tagged by mark_rst_admonitions() before sphinx runs, so their flattened body is
# followed by a sentinel line; _convert_sentinel_boxes() consumes the full
# multi-block body up to that sentinel. Whatever is left (docstring-origin
# admonitions, which carry no sentinel) falls through to _SPHINX_BOX below.
#
# _SPHINX_BOX wraps just the first paragraph: the builder glues it directly under
# the heading (no blank line), so the body ends at the first blank line, EOF, or
# the start of a following block (another heading or list item) even with no
# intervening blank line — a glued-on heading/list is never pulled in. Multi-
# paragraph docstring admonitions are deliberately under-wrapped here: the blocks
# that follow are autodoc scaffolding (Parameters/Returns/Raises), not note body.
# Admonitions nested in a list item are indented by the builder ("  #### NOTE"),
# so the heading may carry leading whitespace; we capture that indent and re-emit
# the blockquote at the same level to keep it inside the list item.
_SPHINX_BOX = re.compile(
    r"^([ \t]*)#### (WARNING|NOTE|TIP|IMPORTANT|CAUTION|DANGER|ATTENTION|HINT|ERROR|SEE ALSO)"
    r"[ \t]*\n(.+?)"
    r"(?=\n[ \t]*\n|\n[ \t]*#{1,6}[ \t]|\n[ \t]*[-*+][ \t]|\n[ \t]*[0-9]+[.)][ \t]|\Z)",
    re.DOTALL | re.MULTILINE,
)
_SPHINX_BOX_ALERT = {
    "WARNING": "warning", "CAUTION": "warning", "DANGER": "warning",
    "ATTENTION": "warning", "ERROR": "warning",
    "NOTE": "note", "IMPORTANT": "note", "SEE ALSO": "note",
    "TIP": "tip", "HINT": "tip",
}


def _sphinx_box_repl(m: re.Match) -> str:
    indent = m.group(1)
    kind = _SPHINX_BOX_ALERT[m.group(2)]
    body = m.group(3).rstrip()
    return "\n".join(_alert_blockquote(indent, kind, body.split("\n")))


_SPHINX_BOX_TITLE_RE = re.compile(
    r"^([ \t]*)#### (WARNING|NOTE|TIP|IMPORTANT|CAUTION|DANGER|ATTENTION|HINT|ERROR|SEE ALSO)"
    r"[ \t]*$"
)
_HEADING_ANY_RE = re.compile(r"^[ \t]*#{1,6}[ \t]")
_SENTINEL_LINE_RE = re.compile(r"^[ \t]*" + re.escape(_ADMONITION_SENTINEL) + r"[ \t]*$")


def _convert_sentinel_boxes(text: str) -> str:
    """Turn sentinel-tagged admonitions (from mark_rst_admonitions) into alert blockquotes.

    Walks line by line: at each bare "#### TITLE" heading, scans ahead for the
    sentinel that marks the end of that admonition's body. The scan stops at the
    next markdown heading, so a sentinel-less docstring "#### NOTE" can never
    reach a later note's sentinel (each tagged note renders its own "#### TITLE"
    immediately above its sentinel) — those headings are left untouched for the
    first-paragraph _SPHINX_BOX fallback. When a sentinel is found, the whole
    body up to it is emitted inside the blockquote and the sentinel line dropped.
    """
    lines = text.split("\n")
    out: list[str] = []
    i, n = 0, len(lines)
    while i < n:
        m = _SPHINX_BOX_TITLE_RE.match(lines[i])
        if not m:
            out.append(lines[i])
            i += 1
            continue
        sidx = None
        j = i + 1
        while j < n:
            if _SENTINEL_LINE_RE.match(lines[j]):
                sidx = j
                break
            if _HEADING_ANY_RE.match(lines[j]):
                break
            j += 1
        if sidx is None:
            out.append(lines[i])
            i += 1
            continue
        indent = m.group(1)
        kind = _SPHINX_BOX_ALERT[m.group(2)]
        body = lines[i + 1:sidx]
        while body and not body[-1].strip():
            body.pop()
        out.extend(_alert_blockquote(indent, kind, body))
        i = sidx + 1
    return "\n".join(out)


_QUOTED_RE = re.compile(r"^[ \t]*>")
_ALERT_HEADER_RE = re.compile(r"^[ \t]*> \[!(NOTE|WARNING|TIP)\]$")
_BLOCK_START_RE = re.compile(r"^[ \t]*([-*+][ \t]|[0-9]+[.)][ \t]|#{1,6}[ \t]|`{3,}|~{3,}|<)")


def _end_alert_blockquotes(text: str) -> str:
    """Put a blank line after an alert blockquote that runs straight into text.

    A shortcode's closing tag used to end the callout. A blockquote has no
    closing tag: a plain line right after it is a lazy continuation and renders
    inside the callout, and so does a second alert directly after it. A
    following list item, heading, fence, or HTML line starts its own block, so
    it's left alone (a blank line there would loosen a list).
    """
    lines = text.split("\n")
    out: list[str] = []
    in_alert = False
    for i, line in enumerate(lines):
        out.append(line)
        # Only blockquotes this script emitted: a `>>>` prompt in a code block
        # also starts with `>`.
        in_alert = bool(_ALERT_HEADER_RE.match(line) or (in_alert and _QUOTED_RE.match(line)))
        nxt = lines[i + 1] if i + 1 < len(lines) else ""
        # A second alert straight after the first is a quoted line too, so it
        # would join the first blockquote as body text.
        if in_alert and nxt.strip() and (
                _ALERT_HEADER_RE.match(nxt)
                or (not _QUOTED_RE.match(nxt) and not _BLOCK_START_RE.match(nxt))):
            out.append("")
    return "\n".join(out)


def _docs_redisvl_deep_repl(m: re.Match) -> str:
    return f'{{{{< relref "{m.group(1)}{m.group(2)}" >}}}}'


def _rewrite_bare_relref_for_moved_layout(
    text: str, src: Path, staging: Path, moved_slugs: list[str]
) -> str:
    """Rewrite bare relrefs (no path component) so they point at the right
    sibling once numbered guides have been moved into how_to_guides/.

    Same-directory relrefs survive the sphinx → bash → relref pipeline as the
    bare slug only; once the source file moves but the target's slug doesn't
    update its prefix, the link breaks. This patches both directions:
    user_guide top-level pages reaching down into how_to_guides/, and pages
    in how_to_guides/ (or use_cases/) reaching back up to getting_started.
    """
    if not moved_slugs:
        return text
    try:
        rel_parts = src.relative_to(staging).parts
    except ValueError:
        return text
    if not rel_parts or rel_parts[0] != "user_guide":
        return text
    in_subdir = len(rel_parts) >= 3  # user_guide/<sub>/<file>
    moved = set(moved_slugs)

    def repl(m: re.Match) -> str:
        target = m.group(1)
        anchor = m.group(2) or ""
        if not in_subdir:
            if target in moved:
                return f'relref "how_to_guides/{target}{anchor}"'
            return m.group(0)
        if target == "getting_started":
            return f'relref "../{target}{anchor}"'
        if target in moved and rel_parts[1] != "how_to_guides":
            return f'relref "../how_to_guides/{target}{anchor}"'
        return m.group(0)

    return re.sub(r'relref "([^"/#]+)(#[^"]*)?"', repl, text)


def transform_page(src: Path, staging: Path, moved_slugs: list[str]) -> None:
    """Apply the per-page sed pipeline (every transform after format())."""
    text = src.read_text(encoding="utf-8")
    text = _BLOCKQUOTE_RE.sub("", text)
    text = _ANSI_RE.sub("", text)
    text = _MYST_ADMONITION.sub(_myst_admonition_repl, text)
    text = _convert_sentinel_boxes(text)
    text = _SPHINX_BOX.sub(_sphinx_box_repl, text)
    # Defensive: drop any sentinel that survived (e.g. a tagged admonition whose
    # heading sphinx rendered unexpectedly) so the marker never leaks into output.
    text = "\n".join(l for l in text.split("\n") if not _SENTINEL_LINE_RE.match(l))
    text = _end_alert_blockquotes(text)
    text = _DOCS_REDISVL_DEEP.sub(_docs_redisvl_deep_repl, text)
    text = _DOCS_REDISVL_SHALLOW.sub(
        lambda m: f"https://redis.io/docs/latest/develop/ai/redisvl/{m.group(1)}", text)
    text = _LINK_WITH_PATH.sub(
        lambda m: f']({{{{< relref "{m.group(1)}{m.group(3)}" >}}}})', text)
    text = _LINK_BARE.sub(
        lambda m: f']({{{{< relref "{m.group(1)}" >}}}})', text)
    if moved_slugs:
        slug_alt = "|".join(re.escape(s) for s in moved_slugs)
        moved_re = re.compile(
            rf'relref "((?:\.\./)*user_guide)/({slug_alt})"')
        text = moved_re.sub(r'relref "\1/how_to_guides/\2"', text)
        text = _rewrite_bare_relref_for_moved_layout(text, src, staging, moved_slugs)
    text = _IMAGE_STATIC.sub(
        lambda m: f'![{m.group(1)}](/images/redisvl/{m.group(2)})',
        text,
    )
    # Upstream `user_guide/cli.ipynb` links to `../api/cli.rst`, but no such
    # page exists in the upstream API toctree (cli is hosted under user_guide
    # itself). The link survives the relref pipeline as `../api/cli` and breaks
    # validation. Drop the link, keep the visible text.
    text = _BROKEN_API_CLI_LINK.sub(r"\1", text)
    # Redis brand guidance: always use "Redis Software" instead of "Redis
    # Enterprise" in published docs, even though upstream redisvl source still
    # uses the legacy term.
    text = text.replace("Redis Enterprise", "Redis Software")
    src.write_text(text, encoding="utf-8")



_API_OTHER_PAGE = re.compile(r"\(([A-Za-z]+)\.md#(redisvl\.[a-zA-Z0-9_.]+)\)")
_API_SAME_PAGE = re.compile(r"\[[^][]+\]\(#(redisvl\.[^)]+)\)")
_HEADING_RE = re.compile(r"^####?(?!#)")
_HEADING_TYPED = re.compile(r"^#### `.+: .*\[.+\]\(#.+\)")


def _awk_join(fields: list[str]) -> str:
    """Reassemble a line the way awk does after a field is modified (OFS=' ')."""
    return " ".join(fields)


def _transform_api_heading(line: str) -> str:
    """Reproduce the gawk signature-formatting block for #### / ##### lines."""
    fields = line.split()
    if len(fields) < 2:
        return line
    f2 = fields[1]
    if f2.startswith("*"):
        f2 = f2.replace("*", "")
    f2 = "`" + f2
    fields[1] = f2
    line = _awk_join(fields)

    if _HEADING_TYPED.match(line):
        # Re-split after rebuild so $4 is the link's target.
        fields = line.split()
        if len(fields) >= 4:
            f4 = "`" + fields[3]
            f4 = re.sub(r"`$", "", f4)
            f4 = re.sub(r"\*$", "", f4)
            fields[3] = f4
            line = _awk_join(fields)
    else:
        line = line + "`"

    line = line.replace(r"\*\*", "**")
    line = line.replace(r"\_", "_")
    line = re.sub(r" ?\*:", ":", line)
    line = re.sub(r"\*`$", "`", line)
    line = line.replace("* *= {", " = {")
    line = line.replace(" *= ", " = ")
    if re.search(r"\[.+\]\(.+relref.+\)", line):
        line = line.replace("[", "`[`")
        line = line.replace("]", "`]")
        line = line.replace(")", ")` ")
    line = line.replace(r"\*", "*")
    return line


def transform_api_page(src: Path) -> None:
    """Reimplementation of the gawk pipeline for ./redis_vl_hugo/api/*.md."""
    out_lines = []
    for line in src.read_text(encoding="utf-8").splitlines():
        # Cross-page relrefs: (foo.md#redisvl.x.y.z) -> ({{< relref "foo/#z" >}}).
        if _API_OTHER_PAGE.search(line):
            def cross_repl(m: re.Match) -> str:
                page = m.group(1)
                last = m.group(2).split(".")[-1].lower()
                return f'({{{{< relref "{page}/#{last}" >}}}})'
            line = _API_OTHER_PAGE.sub(cross_repl, line)
        # Same-page relrefs: [Anything](#redisvl.x.y.z) -> [Anything](#z).
        if _API_SAME_PAGE.search(line):
            def same_repl(m: re.Match) -> str:
                visible = m.group(1).split(".")[-1]
                anchor = visible.lower()
                return f"[{visible}](#{anchor})"
            line = _API_SAME_PAGE.sub(same_repl, line)
        if _HEADING_RE.match(line):
            line = _transform_api_heading(line)
        line = line.replace(r"*[**", r"*[* *")
        line = line.replace(r"*(**", r"*(* *")
        out_lines.append(line)
    src.write_text("\n".join(out_lines) + "\n", encoding="utf-8")


def transform_index_page(src: Path) -> None:
    """Final fix-ups for _index.md pages: drop .md, drop NN_, collapse /index/."""
    text = src.read_text(encoding="utf-8")
    text = text.replace(".md", "/")
    text = re.sub(r"\(([^)]*/)?([0-9]{2}_)", r"(\1", text)
    text = text.replace("/index/", "/")
    src.write_text(text, encoding="utf-8")


def build_index_pages(repo_dir: Path, build_dir: Path, staging: Path) -> list[Path]:
    """Produce all _index.md pages, returning their destination paths."""
    md_root = build_dir / "markdown"
    pages: list[Path] = []

    api_index_src = md_root / "api/index.md"
    api_index_dst = staging / "api/_index.md"
    if api_index_src.exists():
        api_index_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(api_index_src, api_index_dst)
        pages.append(api_index_dst)

    grid_script = BUILD_HELPER_DIR / "redisvl_grid_to_cards.py"
    # Match MyST grid fences like ":::{grid}", "::::{grid} 2",
    # ":::{grid-item-card}" (any number of >=3 colons, no space required).
    grid_marker = re.compile(r"^:{3,}\{grid(?:-item-card)?\}", re.MULTILINE)

    def landing(rel_path: str, hugo_dest: Path, context: str, fallback: Path | None) -> bool:
        upstream = repo_dir / "docs" / rel_path
        # Only run the grid -> cards converter when the upstream MyST source
        # actually uses the sphinx-design grid directives. Legacy versions
        # (v0.6.0 - v0.14.0) ship a plain `{toctree}` index and would otherwise
        # be emptied by the converter; for those, copy the sphinx-built
        # markdown index directly so the auto-TOC bullets survive.
        if upstream.exists() and grid_marker.search(upstream.read_text(encoding="utf-8")):
            hugo_dest.parent.mkdir(parents=True, exist_ok=True)
            run([sys.executable, str(grid_script), str(upstream),
                 str(hugo_dest), "--context", context])
            return True
        if fallback is not None and fallback.exists():
            hugo_dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(fallback, hugo_dest)
            return True
        return False

    targets = [
        ("user_guide/index.md", staging / "user_guide/_index.md", "user_guide",
         md_root / "user_guide/index.md"),
        ("overview/index.md", staging / "overview/_index.md", "user_guide",
         md_root / "overview/index.md"),
        ("concepts/index.md", staging / "concepts/_index.md", "concepts",
         md_root / "concepts/index.md"),
        ("user_guide/how_to_guides/index.md",
         staging / "user_guide/how_to_guides/_index.md", "how_to_guides",
         md_root / "user_guide/how_to_guides/index.md"),
        ("user_guide/use_cases/index.md",
         staging / "user_guide/use_cases/_index.md", "use_cases",
         md_root / "user_guide/use_cases/index.md"),
    ]
    for rel_path, hugo_dest, context, fallback in targets:
        # Only attempt overview/concepts when we actually staged that subtree.
        top = hugo_dest.parent.relative_to(staging).parts[0]
        if top in ("overview", "concepts") and not (staging / top).exists():
            continue
        if landing(rel_path, hugo_dest, context, fallback):
            pages.append(hugo_dest)
    return pages


def rename_strip_numbers(staging: Path) -> None:
    """Drop the leading NN_ from filenames in user_guide/** (skipping _index.md)."""
    for path in (staging / "user_guide").rglob("*.md"):
        if path.name == "_index.md":
            continue
        renamed = re.sub(r"/[0-9]+_", "/", path.as_posix())
        if renamed != path.as_posix():
            new_path = Path(renamed)
            new_path.parent.mkdir(parents=True, exist_ok=True)
            path.rename(new_path)



# Sphinx and Hugo build a heading's ID from its text in different ways, so a
# link that Sphinx resolved can name an ID that Hugo never generates. For
# "Transport Security (Host / Origin Validation)":
#   Sphinx: transport-security-host-origin-validation   (each run of spaces
#           and punctuation becomes one hyphen)
#   Hugo:   transport-security-host--origin-validation  (punctuation is
#           dropped, and each space becomes a hyphen)
# Such a link opens the right page but doesn't jump to the section.
_FENCE_RE = re.compile(r"^[ \t]*(`{3,}|~{3,})")
_ATX_HEADING_RE = re.compile(r"^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$")
_HTML_ID_RE = re.compile(r"""\bid=["']([^"']+)["']""")
_INLINE_LINK_RE = re.compile(r"\[([^\]]*)\]\([^)]*\)")
# `](#id)`, `](page.md#id)` and `]({{< relref "page#id" >}})`.
_FRAGMENT_LINK_RE = re.compile(
    r'(\]\((?:\{\{<\s*relref\s+")?)([^)#"\s]*)#([^)"\s]+)')


def _outside_fences(lines: list[str]):
    """Yield the index of every line that isn't part of a fenced code block."""
    fence = ""
    for i, line in enumerate(lines):
        m = _FENCE_RE.match(line)
        if fence:
            if m and m.group(1).startswith(fence) and not line.strip().strip(fence[0]):
                fence = ""
        elif m:
            fence = m.group(1)
        else:
            yield i


def _sphinx_heading_id(title: str) -> str:
    """The ID Sphinx gives a section with this title (docutils `make_id`)."""
    text = _INLINE_LINK_RE.sub(r"\1", title).lower()
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"^[-0-9]+|-+$", "", re.sub(r"[^a-z0-9]+", "-", text))


def _hugo_heading_id(title: str) -> str:
    """The ID Hugo gives a heading with this source text, before it numbers
    duplicates (goldmark's GitHub-style auto heading ID)."""
    kept = []
    for ch in title:
        if ch in " -":
            kept.append("-")
        elif ch == "_" or ch.isalpha() or ch.isdecimal():
            kept.append(ch.lower())
    return "".join(kept) or "heading"


def _page_anchors(text: str) -> tuple[set[str], dict[str, str]]:
    """Return every ID Hugo renders on a page, and each heading's Hugo ID keyed
    by its Sphinx ID."""
    lines = text.split("\n")
    heading_ids: set[str] = set()
    html_ids: set[str] = set()
    by_sphinx_id: dict[str, str] = {}
    for i in _outside_fences(lines):
        html_ids.update(_HTML_ID_RE.findall(lines[i]))
        m = _ATX_HEADING_RE.match(lines[i])
        # A shortcode in a heading reaches goldmark as a placeholder, so the
        # ID Hugo builds from it can't be worked out here.
        if not m or "{{" in m.group(1):
            continue
        base = hugo_id = _hugo_heading_id(m.group(1))
        n = 0
        while hugo_id in heading_ids:
            n += 1
            hugo_id = f"{base}-{n}"
        heading_ids.add(hugo_id)
        sphinx_id = _sphinx_heading_id(m.group(1))
        if sphinx_id:
            # Sphinx gives a repeated title a counter ID, so only the first
            # heading with this title has this ID.
            by_sphinx_id.setdefault(sphinx_id, hugo_id)
    return heading_ids | html_ids, by_sphinx_id


def retarget_heading_links(staging: Path) -> None:
    """Make links to a heading use the ID Hugo gives it, not the Sphinx one.

    A link changes only when its target page has no such ID and one of that
    page's headings had the ID in Sphinx. Every other link is left alone.
    """
    staging = staging.resolve()
    pages = {p: p.read_text(encoding="utf-8") for p in sorted(staging.rglob("*.md"))}
    anchors = {p: _page_anchors(text) for p, text in pages.items()}

    for page, text in pages.items():
        def repl(m: re.Match) -> str:
            prefix, dest, fragment = m.groups()
            target = page
            if dest:
                base = os.path.normpath(page.parent / re.sub(r"(\.md|/)$", "", dest))
                target = next((p for p in (Path(base + ".md"), Path(base) / "_index.md")
                               if p in anchors), None)
            if target is None:
                return m.group(0)
            ids, by_sphinx_id = anchors[target]
            if fragment in ids or fragment not in by_sphinx_id:
                return m.group(0)
            return f"{prefix}{dest}#{by_sphinx_id[fragment]}"

        lines = text.split("\n")
        for i in _outside_fences(lines):
            if "#" in lines[i]:
                lines[i] = _FRAGMENT_LINK_RE.sub(repl, lines[i])
        new_text = "\n".join(lines)
        if new_text != text:
            page.write_text(new_text, encoding="utf-8")


def copy_tree_into(src: Path, dst: Path) -> None:
    """Recursive copy of *contents* of src into dst (cp -r src/* dst/)."""
    dst.mkdir(parents=True, exist_ok=True)
    for entry in src.iterdir():
        target = dst / entry.name
        if entry.is_dir():
            shutil.copytree(entry, target, dirs_exist_ok=True)
        else:
            shutil.copy2(entry, target)


_ALIAS_ITEM_RE = re.compile(r"^\s*-\s+(.+?)\s*$")


def _alias_block(lines: list[str]) -> tuple[int, int] | None:
    """Locate the frontmatter ``aliases:`` block list as (key, end) indices.

    ``end`` is one past the last ``- item`` line. Returns None when there is no
    frontmatter or no ``aliases`` key; raises ValueError when the key exists but
    is not a block list (scalar, inline list, or empty), since guessing at those
    shapes could drop a live redirect.
    """
    if not lines or lines[0].strip() != "---":
        return None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            return None
        if lines[i].startswith("aliases:"):
            if lines[i].strip() != "aliases:":
                raise ValueError(f"aliases is not a block list: {lines[i].strip()!r}")
            end = i + 1
            while end < len(lines) and _ALIAS_ITEM_RE.match(lines[end]):
                end += 1
            if end == i + 1:
                raise ValueError("aliases key has no items")
            return i, end
    return None


def read_aliases(path: Path) -> list[str]:
    """Return the aliases declared in a page's frontmatter, in order."""
    lines = path.read_text(encoding="utf-8").splitlines()
    block = _alias_block(lines)
    if block is None:
        return []
    key, end = block
    return [_ALIAS_ITEM_RE.match(line).group(1).strip("'\"")
            for line in lines[key + 1:end]]


def merge_aliases(path: Path, extra: list[str], *, create: bool = False) -> None:
    """Append any of ``extra`` the page does not already declare.

    Latest-version pages always carry a computed alias, so a page without an
    aliases block is an error there. Versioned pages carry none, so ``create``
    adds the block at the end of the frontmatter.
    """
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    block = _alias_block(lines)
    if block is None:
        close = next((i for i in range(1, len(lines)) if lines[i].strip() == "---"), None)
        if not create or not lines or lines[0].strip() != "---" or close is None:
            raise ValueError(f"{path}: no aliases block to merge into")
        lines[close:close] = ["aliases:"]
        key, end = close, close + 1
    else:
        key, end = block
    present = set(read_aliases(path))
    missing = [a for a in extra if a not in present]
    if not missing:
        return
    lines[end:end] = [f"- {a}" for a in missing]
    path.write_text("\n".join(lines) + ("\n" if text.endswith("\n") else ""),
                    encoding="utf-8")


def collect_existing_aliases(staging: Path, dest: Path) -> dict[Path, list[str]]:
    """Read the aliases of every page in ``dest`` that ``staging`` will overwrite.

    format_page writes only the computed /integrate/redisvl/... alias, so any
    alias added later -- by hand, or by the alias_check workflow when a page
    moves -- would otherwise be deleted on every sync, and alias_check would
    then propose it again (DOC-7155).
    """
    found: dict[Path, list[str]] = {}
    for page in sorted(staging.rglob("*.md")):
        rel = page.relative_to(staging)
        existing = dest / rel
        if not existing.exists():
            continue
        try:
            aliases = read_aliases(existing)
        except ValueError as exc:
            print(f"  ! {existing}: {exc}; its aliases are not preserved", flush=True)
            continue
        if aliases:
            found[rel] = aliases
    return found


def restore_aliases(found: dict[Path, list[str]], dest: Path, *,
                    create: bool = False) -> None:
    for rel, aliases in found.items():
        try:
            merge_aliases(dest / rel, aliases, create=create)
        except ValueError as exc:
            print(f"  ! {exc}; its aliases are not preserved", flush=True)


def write_to_destination(staging: Path, repo_dir: Path, version: str, *, is_latest: bool) -> None:
    """Final step 14 of the bash pipeline."""
    if is_latest:
        preserved = collect_existing_aliases(staging, CONTENT_BASE)
        for sub in ("api", "user_guide", "overview", "concepts"):
            target = CONTENT_BASE / sub
            if target.exists():
                shutil.rmtree(target)
        copy_tree_into(staging, CONTENT_BASE)
        restore_aliases(preserved, CONTENT_BASE)
        arch_svg = repo_dir / "docs/_static/redisvl-architecture.svg"
        if arch_svg.exists():
            STATIC_BASE.mkdir(parents=True, exist_ok=True)
            shutil.copy2(arch_svg, STATIC_BASE / "redisvl-architecture.svg")
        return

    versioned = CONTENT_BASE / version
    preserved = collect_existing_aliases(staging, versioned)
    for sub in ("api", "user_guide", "overview", "concepts"):
        target = versioned / sub
        if target.exists():
            shutil.rmtree(target)
    versioned.mkdir(parents=True, exist_ok=True)
    copy_tree_into(staging, versioned)
    root_index = CONTENT_BASE / "_index.md"
    if root_index.exists():
        shutil.copy2(root_index, versioned / "_index.md")
    archiver = BUILD_HELPER_DIR / "version_archiver.py"
    run([sys.executable, str(archiver), "redisvl", version, "--skip-archive"])
    restore_aliases(preserved, versioned, create=True)


_UNICODE_QUOTES = re.compile(r"[\u201C\u201D]")


def normalize_unicode_quotes(root: Path) -> None:
    # os.walk + onerror tolerates concurrent FS changes (transient missing
    # subdirs) that have been observed on macOS while this sync runs.
    for dirpath, _, filenames in os.walk(root, onerror=lambda _e: None):
        for name in filenames:
            path = Path(dirpath) / name
            try:
                text = path.read_text(encoding="utf-8")
            except (UnicodeDecodeError, OSError):
                continue
            new_text = _UNICODE_QUOTES.sub('"', text)
            if new_text != text:
                try:
                    path.write_text(new_text, encoding="utf-8")
                except OSError:
                    continue


def sync_version(version: str, *, is_latest: bool, repo_dir: Path,
                 build_dir: Path | None, skip_install: bool, keep_build: bool,
                 staging_dir: Path | None = None) -> None:
    if build_dir is None:
        build_dir = Path("build-latest" if is_latest else f"build-{version}")
    if staging_dir is None:
        staging_dir = STAGING_DIR
    print(f"\n=== redisvl {version} (latest={is_latest}) ===", flush=True)
    ensure_repo(repo_dir, version)
    if not skip_install:
        extras = discover_extras(repo_dir)
        target = str(repo_dir)
        if extras:
            target = f"{target}[{','.join(extras)}]"
        run([sys.executable, "-m", "pip", "install", "--quiet", "-e", target])
        # Per-version dependency pins so sphinx-autodoc reproduces the
        # docstrings published on docs.redisvl.com for this release. See
        # REDIS_PY_PINS / PYDANTIC_PINS at the top of this module for the
        # rationale behind each row.
        redis_pin = _resolve_pin(version, REDIS_PY_PINS)
        run([sys.executable, "-m", "pip", "install", "--quiet", "--upgrade",
             redis_pin])
        # Pydantic install is fail-soft: a newer redisvl release may hard-pin
        # pydantic outside this window, in which case we accept the drift
        # rather than abort the sync.
        pydantic_pin = _resolve_pin(version, PYDANTIC_PINS)
        pin = subprocess.run(
            [sys.executable, "-m", "pip", "install", "--quiet", pydantic_pin],
            check=False,
        )
        if pin.returncode != 0:
            print(f"  ! {pydantic_pin} pin failed (likely a newer "
                  "redisvl requirement); continuing with the resolved version",
                  flush=True)
    strip_empty_markdown_cells(repo_dir)
    mark_rst_admonitions(repo_dir)
    preserve_mermaid_fences(repo_dir)
    sphinx_build(repo_dir, build_dir)
    stage_markdown(repo_dir, build_dir, staging_dir)
    moved_slugs = move_numbered_user_guides(staging_dir, repo_dir)

    # Step 9: format + transform every page in the staging tree.
    all_pages = sorted(staging_dir.rglob("*.md"))
    for page in all_pages:
        format_page(page, is_latest=is_latest)
        transform_page(page, staging_dir, moved_slugs)

    # Step 10: API page transforms.
    for api_page in sorted((staging_dir / "api").glob("*.md")):
        if api_page.name == "_index.md":
            continue
        transform_api_page(api_page)

    # Step 11-12: index pages.
    index_pages = build_index_pages(repo_dir, build_dir, staging_dir)
    for index_page in index_pages:
        format_page(index_page, is_latest=is_latest)
        transform_index_page(index_page)

    # Step 13: rename to drop NN_.
    rename_strip_numbers(staging_dir)

    # Step 13b: point heading links at the IDs Hugo generates. Runs on the
    # final file names so that links between pages resolve.
    retarget_heading_links(staging_dir)

    # Step 14: write to destination tree.
    write_to_destination(staging_dir, repo_dir, version, is_latest=is_latest)

    # Step 15: normalize unicode quotes everywhere we may have written.
    normalize_unicode_quotes(CONTENT_BASE)

    if not keep_build and build_dir.exists():
        shutil.rmtree(build_dir, ignore_errors=True)
    if staging_dir.exists():
        shutil.rmtree(staging_dir, ignore_errors=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", required=True,
                        help="redisvl release semver, e.g. 0.18.0 (no v prefix)")
    parser.add_argument("--latest", action="store_true",
                        help="Treat this version as the latest (root content + SVG copy)")
    parser.add_argument("--repo", default=str(DEFAULT_REPO_DIR),
                        help="Path to a local clone of redis-vl-python (cloned if missing)")
    parser.add_argument("--build-dir", default=None,
                        help="Override sphinx output directory")
    parser.add_argument("--staging-dir", default=None,
                        help="Override the redis_vl_hugo staging directory "
                             "(use a per-version path when running in parallel)")
    parser.add_argument("--keep-build", action="store_true",
                        help="Keep the build-* and redis_vl_hugo dirs after sync")
    parser.add_argument("--skip-install", action="store_true",
                        help="Do not run 'pip install -e' on the upstream repo")
    args = parser.parse_args()

    sync_version(
        args.version,
        is_latest=args.latest,
        repo_dir=Path(args.repo),
        build_dir=Path(args.build_dir) if args.build_dir else None,
        staging_dir=Path(args.staging_dir) if args.staging_dir else None,
        skip_install=args.skip_install,
        keep_build=args.keep_build,
    )


if __name__ == "__main__":
    main()
