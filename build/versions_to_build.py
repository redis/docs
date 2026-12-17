#!/usr/bin/env python3
"""Choose which older product versions a staging build makes.

A staging site is a preview of what a branch changes. The older versions of
Redis for Kubernetes, Redis Software, RDI and RedisVL take about a hundred jobs
to build and upload, and most branches change none of them. So a staging build
makes an older version only when the branch changes it:

  - A version is built when the branch changes a file in its folder, or an
    embed or an image that one of its pages uses. These are the pages that the
    bot's comment on the pull request links to
    (.github/workflows/autocomment_staging_links.yaml), so its links to the
    pages of older versions lead somewhere.
  - Every version is built when the branch changes the code that builds them:
    the layouts, the assets, or the scripts and settings that the jobs of the
    older versions run. Only a build shows whether such a change breaks the
    older versions, and the build of main is too late to find out.

A staging site has no pages for the versions that weren't built. The build of
main makes every version and doesn't use this script
(.github/workflows/main.yml).

usage: versions_to_build.py <base commit> [<head commit>]

<base commit> is the commit the branch started from, which is its merge base
with main. <head commit> is the branch's last commit. Without it, the script
compares the base with HEAD and reads the pages from the working tree, as the
workflow does.

The versions that exist are read from the environment variables
KUBERNETES_VERSIONS, RS_VERSIONS, RDI_VERSIONS and REDISVL_VERSIONS. Each one
is a JSON list of folder names, as the workflow's "Discover versions" step
writes them. Prints one line per product, in the form that $GITHUB_OUTPUT
takes, and says on standard error what it chose and why:

  kubernetes_build=["7.8.6-1"]
  rs_build=[]
  rdi_build=[]
  redisvl_build=[]

If the changed files can't be listed, every version is built.
"""
import json
import os
import re
import subprocess
import sys

# Where each product keeps its versions: one folder per older version, next to
# the pages of the latest one.
PRODUCTS = {
    'kubernetes': 'content/operate/kubernetes/',
    'rs': 'content/operate/rs/',
    'rdi': 'content/integrate/redis-data-integration/',
    'redisvl': 'content/develop/ai/redisvl/',
}

EMBEDS = 'content/embeds/'
IMAGES = 'static/images/'

# The code that builds every version. A change to it can break the build of an
# older version and leave the build of the latest pages alone: the older pages
# use shortcodes in ways that the latest pages no longer do, and the workflow
# patches two of the layouts for each version.
#
# The scripts are the ones that the jobs of the older versions run, in the
# workflow and through `make components`. Add a script here when those jobs
# start to run it. The other tools in build/ have no part in a version's build.
SHARED = re.compile(
    r'^(layouts/|assets/'
    r'|build/(make\.py|components/|generate_version_sitemap\.py|make_doc_bundles\.py|merge_sitemaps\.py)'
    r'|\.github/workflows/main\.yml$'
    r'|(config\.toml|Makefile|package\.json|package-lock\.json|requirements\.txt'
    r'|postcss\.config\.js|tailwind\.config\.js|tailwindcss\.whitelist\.txt)$)')


def git(*args):
    return subprocess.run(['git', *args], check=True, capture_output=True, text=True).stdout


def changed_files(base, head):
    """The path of every file that differs between base and head."""
    return [path for path in git('diff', '--name-only', '--no-renames', '-z', base, head).split('\0') if path]


def pages_that_name(names, head):
    """The files in the products' folders that have one of the names in them.

    A page uses an embed by its file name and an image by its path from
    static/, so a page that has the name of a changed one in it is taken to
    use it. A name in a page for another reason only costs a build."""
    patterns = [arg for name in names for arg in ('-e', name)]
    tree = [head] if head else []
    found = subprocess.run(
        ['git', 'grep', '-l', '-z', '-F', *patterns, *tree, '--', *PRODUCTS.values()],
        capture_output=True, text=True)
    if found.returncode not in (0, 1):  # 1 is "no page has the names"
        raise subprocess.CalledProcessError(found.returncode, found.args, stderr=found.stderr)
    prefix = head + ':' if head else ''
    return [path[len(prefix):] for path in found.stdout.split('\0') if path]


def choose(versions, changed, pages_that_name):
    """(the versions to build per product, why).

    versions maps each product to the list of its versions, changed is the
    list of the files that the branch changes, and pages_that_name(names)
    gives the pages that have one of the names in them."""
    shared = [path for path in changed if SHARED.match(path)]
    if shared:
        return dict(versions), 'the branch changes %s, which is part of the code that builds every version' % shared[0]

    touched = list(changed)
    used = {os.path.basename(path) for path in changed if path.startswith(EMBEDS)}
    used |= {path[len('static/'):] for path in changed if path.startswith(IMAGES)}
    if used:
        touched += pages_that_name(sorted(used))

    build = {}
    for product, folder in PRODUCTS.items():
        build[product] = [
            version for version in versions[product]
            if any(path.startswith(folder + version + '/') for path in touched)]
    if any(build.values()):
        return build, 'the branch changes their folders, or embeds or images that their pages use'
    return build, 'the branch changes none of them'


def main():
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    base = sys.argv[1]
    head = sys.argv[2] if len(sys.argv) == 3 else None

    versions = {
        product: json.loads(os.environ.get(product.upper() + '_VERSIONS') or '[]')
        for product in PRODUCTS}

    try:
        build, why = choose(
            versions, changed_files(base, head or 'HEAD'),
            lambda names: pages_that_name(names, head))
    except (subprocess.CalledProcessError, OSError) as error:
        build, why = versions, 'the changed files could not be listed (%s)' % error

    for product in PRODUCTS:
        print('%s_build=%s' % (product, json.dumps(build[product], separators=(',', ':'))))

    count = sum(len(chosen) for chosen in build.values())
    total = sum(len(known) for known in versions.values())
    print('Building %d of %d older versions: %s.' % (count, total, why), file=sys.stderr)
    for product in PRODUCTS:
        if build[product]:
            print('  %s: %s' % (product, ' '.join(build[product])), file=sys.stderr)


if __name__ == '__main__':
    main()
