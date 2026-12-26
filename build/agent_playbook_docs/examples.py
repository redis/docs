"""Read the standard TCE sources for Playbooks validation.

Site builds use build/local_examples.py and clients-example. This adapter exposes
those same processed source files and named steps to the API example checks.
"""

from functools import lru_cache
from pathlib import Path
import re
import shutil
import sys
from textwrap import dedent
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "build"))
from components.example import Example
from local_examples import get_example_id_from_file, get_language_from_extension

DOCS = ROOT / "content/develop/ai/context-engine/agent-playbooks"
SOURCES = ROOT / "local_examples/iris/playbooks"
GUIDES = ("quickstart", "faqs", "skills", "proposals", "retrieval", "mcp", "limits")
AGENT_GUIDES = ("openai_agent", "langgraph_agent")
PAGE_NAMES = {"faqs": "manage-faqs", "skills": "manage-skills"}
CLIENTS = {}
for row in (ROOT / "build/example-test-harness/clients.tsv").read_text().splitlines():
    if row.split("\t", 1)[0] in ("iris-python", "iris-curl"):
        fields = row.split("\t")
        CLIENTS[fields[6].rsplit(".", 1)[1]] = fields[1]
assert set(CLIENTS) == {"py", "sh"}
UPDATE_SET = "iris_playbook_proposals_update"
ALL_CLIENTS = {**CLIENTS, "cli.sh": "CLI (Iris)", "mts": "TypeScript (Iris)"}
CALLS = re.compile(r'\{\{< clients-example\s+([^>]*?)/>\}\}', re.S)
ATTRS = re.compile(r'(\w+)="([^"]*)"')
FENCE = re.compile(r"```(?:python|bash)\n(.*?)\n```", re.S)


def source_path(page, suffix, action=None):
    name = f"{page}_{action}" if action else "mcp_client" if page == "mcp" else page
    return SOURCES / page / f"{name}.{suffix}"


@lru_cache(maxsize=128)
def _processed(path, mtime):
    with TemporaryDirectory(prefix="playbook-tce-") as directory:
        target = Path(directory) / path.name
        shutil.copy2(path, target)
        example = Example(get_language_from_extension(path.name), str(target))
        assert example.named_steps, f"No named steps in {path}"
        return target.read_text(), example.named_steps


def processed(path):
    return _processed(path, path.stat().st_mtime_ns)


def bundle(set_id):
    result = {}
    for path in SOURCES.rglob("*"):
        suffix = "cli.sh" if path.name.endswith(".cli.sh") else path.suffix.lstrip(".")
        if suffix in ALL_CLIENTS and get_example_id_from_file(str(path)) == set_id:
            assert suffix not in result, f"Duplicate {suffix} source in {set_id}"
            result[suffix] = path
    assert result, f"Unknown Playbook example set: {set_id}"
    return result


def step(path, name):
    source, steps = processed(path)
    assert name in steps, f"Missing {name} in {path}"
    start, end = map(int, steps[name].split("-"))
    return "\n".join(source.splitlines()[start - 1:end])


def calls(page):
    source = (DOCS / f"{PAGE_NAMES.get(page, page)}.md").read_text()
    return [dict(ATTRS.findall(body)) for body in CALLS.findall(source)]


def walkthrough_calls(page):
    steps = calls(page)
    if page == "proposals":
        # Exercise the optional dismiss/restore path while the reviewed FAQ is open.
        trash = next(item for item in steps if item["step"] == "playbook-proposal-trash")
        steps.remove(trash)
        review = next(i for i, item in enumerate(steps) if item["step"] == "playbook-proposal-final-review")
        steps.insert(review, trash)
    return steps


def blocks(page):
    """Collect the Python and cURL steps published in each walkthrough."""
    result = []
    seen = set()
    for attrs in walkthrough_calls(page):
        if attrs["set"] == UPDATE_SET:
            continue
        if not {CLIENTS["py"], CLIENTS["sh"]}.issubset(attrs.get("lang_filter", "").split(",")):
            continue
        name = attrs["step"]
        assert name not in seen, f"Duplicate step in {page}: {name}"
        seen.add(name)
        files = bundle(attrs["set"])
        result.append((name, [step(files[suffix], name) for suffix in CLIENTS]))
    return result


def skill_package():
    return step(source_path("skills", "sh"), "playbook-skill-package")


def scripts(page, omit=()):
    selected = [block for block in blocks(page) if block[0] not in omit]
    if page not in ("quickstart", "mcp"):
        setup = next(block for block in blocks("quickstart") if block[0] == "playbook-connect")
        selected.insert(0, setup)
    result = {suffix: "\n\n".join(block[1][i] for block in selected) + "\n"
              for i, suffix in enumerate(CLIENTS)}
    if page == "skills":
        result["sh"] = skill_package() + "\n\n" + result["sh"]
    result["sh"] = "set -euo pipefail\n\n" + result["sh"]
    return result


def full_examples():
    return {source_path(page, suffix): processed(source_path(page, suffix))[0]
            for page in ("quickstart", "skills") for suffix in ("py", "sh", "cli.sh")}


def cli_script(page):
    selected = [attrs for attrs in walkthrough_calls(page)
                if "CLI (Iris)" in attrs.get("lang_filter", "").split(",")
                and attrs["set"] != UPDATE_SET
                and not attrs["set"].endswith(("_delete", "_withdraw"))]
    if not selected:
        return None
    pieces = []
    if page != "quickstart":
        pieces.append(step(source_path("quickstart", "cli.sh"), "playbook-connect"))
    for attrs in selected:
        pieces.append(step(bundle(attrs["set"])["cli.sh"], attrs["step"]))
    if page == "skills":
        pieces.insert(0, skill_package())
    return "set -euo pipefail\n\n" + "\n\n".join(pieces) + "\n"


def update_scripts():
    paths = bundle(UPDATE_SET)
    pieces = {suffix: [] for suffix in ALL_CLIENTS}
    for attrs in calls("proposals"):
        if attrs["set"] != UPDATE_SET:
            continue
        for suffix in pieces:
            assert ALL_CLIENTS[suffix] in attrs["lang_filter"].split(",")
            pieces[suffix].append(step(paths[suffix], attrs["step"]))
    return {suffix: "\n\n".join(parts) + "\n" for suffix, parts in pieces.items()}


def agent_scripts():
    return {(page, suffix): processed(source_path(page, suffix))[0]
            for page in AGENT_GUIDES for suffix in ("py",)}


def standalone_python(page, heading):
    assert (page, heading) == ("quickstart", "Use Python asynchronously")
    return processed(SOURCES / "async/async_example.py")[0]


def connection_setup():
    """Return the quickstart's shell commands for loading a trusted dotenv file."""
    for source in re.findall(r"(?ms)^    ```bash\n(.*?)^    ```", (DOCS / "quickstart.md").read_text()):
        if "source .env" in source:
            return dedent(source)
    raise ValueError("The quickstart dotenv loading command is missing")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for path in args.output.glob("*_download.*"):
        path.unlink()
    for page in GUIDES:
        for suffix, source in scripts(page).items():
            (args.output / f"{page}_example.{suffix}").write_text(source)
        if source := cli_script(page):
            (args.output / f"{page}_example.cli.sh").write_text(source)
    for suffix, source in update_scripts().items():
        (args.output / f"proposals_update_example.{suffix}").write_text(source)
    for path, source in full_examples().items():
        suffix = "cli.sh" if path.name.endswith(".cli.sh") else path.suffix[1:]
        name = path.name.removesuffix("." + suffix)
        (args.output / f"{name}_copy.{suffix}").write_text(source)
    for (page, suffix), source in agent_scripts().items():
        (args.output / f"{page}_example.{suffix}").write_text(source)
    (args.output / "async_search_example.py").write_text(standalone_python("quickstart", "Use Python asynchronously"))
