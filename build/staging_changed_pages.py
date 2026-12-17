#!/usr/bin/env python3
"""List the content files whose pages a branch changes.

The staging diff (static/js/staging-diff.js) uses the list to take a reviewer
from one changed page to the next. CI runs this before a staging build and
saves the output as `staging-changed-pages` in the repository root, where
layouts/partials/staging-diff-pages.html reads it.

usage: staging_changed_pages.py <base commit>

<base commit> is the commit the branch started from, which is its merge base
with main. Prints one line per file: a status, a tab, and the file's path
under content/.

  A  the branch adds the page
  M  the branch changes the page
  U  the page uses an image or an embed that the branch changes

The lines are in the order of the pages' addresses, and that is the order in
which a reviewer goes through the pages.

A page that the branch removes is left out, and so is a file that no longer
exists in the working tree: the main build removes the folders of the older
product versions before it runs Hugo.
"""
import os
import re
import subprocess
import sys

CONTENT = 'content/'
EMBEDS = 'content/embeds/'
IMAGES = 'static/images/'


def changed_files(base):
    """(status, path) for every file that differs between base and HEAD."""
    out = subprocess.run(
        ['git', 'diff', '--name-status', '--no-renames', '-z', base, 'HEAD', '--', 'content', 'static/images'],
        check=True, capture_output=True, text=True).stdout
    fields = out.split('\0')
    return [(fields[i], fields[i + 1]) for i in range(0, len(fields) - 1, 2)]


def is_page(path):
    return path.startswith(CONTENT) and path.endswith('.md') and not path.startswith(EMBEDS)


def address(path):
    """Where the page of a content file is on the site, as the bot that posts
    the staging links works it out. The list is in the order of these
    addresses, which is the order of the links in the bot's comment."""
    return re.sub(r'(/_?index)?\.md$', '/', path[len(CONTENT):])


def users_of(needles):
    """The pages whose source matches one of the patterns."""
    if not needles:
        return []
    pattern = re.compile('|'.join(needles))
    found = []
    for root, _dirs, names in os.walk('content'):
        for name in names:
            path = os.path.join(root, name).replace(os.sep, '/')
            if not is_page(path):
                continue
            with open(path, encoding='utf-8', errors='replace') as source:
                if pattern.search(source.read()):
                    found.append(path)
    return found


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    pages = {}
    needles = []
    for status, path in changed_files(sys.argv[1]):
        if status == 'D':
            continue
        if is_page(path):
            pages[path] = 'A' if status == 'A' else 'M'
        elif path.startswith(IMAGES):
            # A page names an image by its address on the site: /images/…
            needles.append(re.escape(path[len('static/'):]))
        elif path.startswith(EMBEDS):
            # {{< embed-md "name.md" >}} and {{< embed-yaml "folder/name.md" >}}
            name = path[len(EMBEDS):]
            names = {re.escape(name), re.escape(os.path.basename(name))}
            needles.append(r'embed-(?:md|yaml)\s+"(?:%s)"' % '|'.join(sorted(names)))
    for path in users_of(needles):
        pages.setdefault(path, 'U')
    for path in sorted(pages, key=address):
        if os.path.exists(path):
            print(pages[path] + '\t' + path[len(CONTENT):])


if __name__ == '__main__':
    main()
