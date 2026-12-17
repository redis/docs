#!/usr/bin/env python3
"""List the lines that a branch changes in the files that pages are made from,
and the pictures that it changes.

The staging diff (static/js/staging-diff.js) uses the list to take a reviewer
from a change on a staging page to the place in the branch's diff on GitHub
where that change was made. The page shows rendered text, and GitHub wants a
file and a line, so the script on the page looks for the changed line that
holds the words of the change. CI runs this before a staging build and saves
the output as `staging-changed-lines.json` in the repository root, where
layouts/partials/staging-diff-lines.html reads it.

usage: staging_changed_lines.py <base commit>

<base commit> is the commit the branch started from, which is its merge base
with main. Prints one JSON object:

  {"files": [{"path": "content/…/page.md",
              "id": "<the file's anchor in a diff on GitHub>",
              "hunks": [{"old": 15, "del": ["a removed line", …],
                         "new": 18, "add": ["an added line", …]}, …]}, …]}

`old` and `new` are the numbers of the first removed and the first added line
of a hunk, as GitHub numbers the two sides of a diff. `id` is the SHA-256 of
the path, which is how GitHub names a file's part of a diff page.

The files are the ones that a page takes its words from: the Markdown under
content/ (a page's own file and the embeds), the code examples under
local_examples/, which the clients-example shortcode shows, and the data
files under data/, such as the method signatures on a command's page.

A picture under static/images that the branch changes is listed with no
hunks. A page that shows it has a change that no line accounts for, and the
picture's own part of the diff is the place to send a reviewer to.

A file that the branch removes is left out: it has no page on the staging
site. So is any other file that isn't text.

Every staging page loads the list, so it has a limit: MAX_LINES lines in all.
A branch that changes more than that keeps its files in the list and loses
the lines of some of them: the code examples and data files first, then the
content files that it adds (a new page shows no changes to click on), then
the content files with the most lines. A click on a change in such a file
opens the file's diff, not a line.
"""
import hashlib
import json
import re
import subprocess
import sys

# A line longer than this is cut. The words at its start are enough to find it.
MAX_LINE = 2000
# The most lines that the list holds.
MAX_LINES = 20000
HUNK = re.compile(r'^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@')
BINARY = re.compile(r'^Binary files .* and b/(.*) differ$')
CONTENT = 'content/'
IMAGES = 'static/images/'
EXAMPLES = 'local_examples/'
DATA = 'data/'


def diff(base):
    """The branch's changes to the files that pages are made from, with no
    lines of context, so that every hunk holds changed lines only."""
    return subprocess.run(
        ['git', '-c', 'core.quotePath=false', 'diff', '--unified=0', '--no-renames', '--no-color', '--no-ext-diff',
         base, 'HEAD', '--', CONTENT, IMAGES, EXAMPLES, DATA],
        check=True, capture_output=True, text=True, errors='replace').stdout


def entry(path):
    return {'path': path, 'id': hashlib.sha256(path.encode('utf-8')).hexdigest(), 'hunks': []}


def size(f):
    return sum(len(h['del']) + len(h['add']) for h in f['hunks'])


def trim(files, added, limit=MAX_LINES):
    """Takes the lines out of files until the list has `limit` lines at most:
    out of the code examples and the data files first, then out of the
    content files in `added`, and the longest first."""
    def rank(f):
        return 0 if not f['path'].startswith(CONTENT) else 1 if f['path'] in added else 2
    total = sum(size(f) for f in files)
    for f in sorted(files, key=lambda f: (rank(f), -size(f))):
        if total <= limit:
            break
        total -= size(f)
        f['hunks'] = []
    return files


def parse(text):
    files, added, current, hunk, gone, new = [], set(), None, None, False, False
    for line in text.split('\n'):
        if line.startswith('diff --git '):
            current, hunk, gone, new = None, None, False, False
        elif line.startswith('@@ ') and current is not None:
            m = HUNK.match(line)
            if not m:
                hunk = None
                continue
            hunk = {'old': int(m.group(1)), 'del': [], 'new': int(m.group(3)), 'add': []}
            # With no lines on a side, git names the line before the change.
            if m.group(2) == '0':
                hunk['old'] += 1
            if m.group(4) == '0':
                hunk['new'] += 1
            current['hunks'].append(hunk)
        elif hunk is not None:
            # Inside a hunk every line is a changed line, whatever it starts
            # with after its sign: an added line "++ x" reads "+++ x".
            if line.startswith('-'):
                hunk['del'].append(line[1:MAX_LINE + 1])
            elif line.startswith('+'):
                hunk['add'].append(line[1:MAX_LINE + 1])
        elif line.startswith('deleted file mode'):
            gone = True
        elif line.startswith('new file mode'):
            new = True
        elif line.startswith('Binary files '):
            # "Binary files a/<path> and b/<path> differ", or "… and /dev/null differ" for a removed file.
            m = BINARY.match(line)
            if m and not gone and m.group(1).startswith(IMAGES):
                files.append(entry(m.group(1)))
        elif line.startswith('+++ '):
            # "+++ b/<path>", or "+++ /dev/null" for a removed file. Git puts
            # a tab after a path that has a space in it.
            path = line[6:].rstrip('\t') if line.startswith('+++ b/') else None
            if path and not gone:
                current = entry(path)
                files.append(current)
                if new:
                    added.add(path)
    return trim([f for f in files if f['hunks'] or f['path'].startswith(IMAGES)], added)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    json.dump({'files': parse(diff(sys.argv[1]))}, sys.stdout, ensure_ascii=False, separators=(',', ':'))
    sys.stdout.write('\n')


if __name__ == '__main__':
    main()
