/* =========================================================================
   Staging diff  —  static/js/staging-diff.js

   Loaded on staging builds only (see layouts/partials/staging-diff.html). It
   shows a reviewer what the branch changes on the page they opened:

     1. It fetches the same page from the live site (/docs/latest/…).
     2. It compares the two rendered articles in the browser.
     3. It marks added, removed and changed content in the page, and adds a
        small bar to step through the changes and to switch between
        "Changes", "Before" and "After". Switching keeps the reader on the
        same paragraph.
     4. It opens the page on its first change, and puts a reloaded page back
        where it was.
     5. When the build has listed the pages that the branch changes, the bar
        also goes from one of those pages to the next, so a reviewer can go
        through the whole branch from one link.
     6. When the build has listed the lines that the branch changes, a click
        on a change opens the branch's diff on GitHub at the line that made
        it.
     7. The comments that reviewers leave on lines of the branch's pull
        request are shown on the page, at the text that the line makes.
     8. The list of the branch's pages ends with an option, "Show all on one
        page", that puts every page that the branch changes on this page,
        one after the other, so a reviewer can read the whole branch in one
        scroll. The site's menus beside the pages show the page that is
        being read. The same option goes back to one page.
     9. "Side by side", the fourth of the bar's modes, shows the page twice,
        next to each other: as it is on the live site, and as the branch
        builds it. Each is the whole page, so a change of look shows too.

   How the comparison stays honest
   - Both sides are compared as inert copies: the live page parsed with
     DOMParser, and a clone of this page taken before any other script has
     touched it. Scripts never run on either copy.
   - The marks never change the text of the page's own elements. Added text is
     wrapped, never rewritten. Removed inline text is drawn by CSS from a data
     attribute, so `textContent`, the copy buttons and selections still give
     the branch's text only. Removed blocks are separate, clearly classed
     copies.
   - "After" hides every trace of the removed content, so the page reads
     exactly as the branch built it.

   No dependencies. The diff is Myers' O(ND) algorithm, used three times: on
   the blocks of a container, on the lines of a code block, and on the words
   of a paragraph.
   ========================================================================= */
(function () {
  'use strict';

  var script = document.currentScript;
  var opts = (script && script.dataset) || {};

  /* A staging page can be shown inside another one: "Show all on one page"
     puts each of the branch's other pages in a frame (see "all the pages on
     one page").
     In a frame this script does the same work, and shows no bar. The page
     that holds the frame has the bar, and it tells this script where the
     window is (see `view`). EMBED is what that page gives this one, or null
     on a page that was opened the usual way. */
  var EMBED = null;
  try {
    if (window.frameElement && window.parent !== window && window.parent.__sdiffAll) {
      EMBED = window.parent.__sdiffAll.join(window.frameElement) || null;
    }
  } catch (e) {
    EMBED = null;
  }

  function dirPath(u) {
    if (!u) return '';
    try {
      var p = new URL(u, location.href).pathname;
      return p.charAt(p.length - 1) === '/' ? p : p + '/';
    } catch (e) {
      return '';
    }
  }

  /* "Side by side" has two frames of its own (see "side by side"), and each
     holds a whole page that scrolls in its frame. SIDE is 'new' in the frame
     with this branch's page and 'old' in the frame with the live page. In
     the live page the script works the other way round (MIRROR): the page it
     is on is the live one, and the page it compares with is the branch's.
     What it marks as added there is what the branch removes. The live page
     has no settings for this script, and takes none from its own tag. */
  var SIDE = (EMBED && EMBED.side) || '';
  var MIRROR = SIDE === 'old';
  if (MIRROR) opts = {};

  /* The staging root comes from Hugo's baseURL, because a branch name can hold
     slashes and so can't be read back out of the address. */
  var NEW_ROOT = MIRROR ? EMBED.roots.live : dirPath(opts.stagingRoot || window.HUGO_BASEURL);
  var OLD_ROOT = MIRROR ? EMBED.roots.staging : dirPath(opts.liveRoot || '/docs/latest/');
  /* In a frame the page's address is given, in case the frame couldn't take
     it (see writeFrame()). */
  var here = EMBED ? EMBED.path : location.pathname;
  if (here + '/' === NEW_ROOT) here = NEW_ROOT;
  if ((!MIRROR && NEW_ROOT.indexOf('/docs/staging/') < 0) || here.indexOf(NEW_ROOT) !== 0) return;
  if (window.__sdiff) return;

  var OLD_URL = OLD_ROOT + here.slice(NEW_ROOT.length);
  var NEW_BARE = NEW_ROOT.slice(0, -1);
  var OLD_BARE = OLD_ROOT.slice(0, -1);
  var DEBUG = /[?&]sdiff-debug\b/.test(location.search);
  var MODE_KEY = 'sdiff-mode';
  var MODES = ['changes', 'before', 'after'];

  var api = (window.__sdiff = { state: 'loading', oldUrl: OLD_URL });

  /* The pages that the branch changes, when the build has listed them (see
     "the pages the branch changes" further down). The list is asked for
     first: the bar waits for it. A copy is kept for the next page, which
     then has it at once. */
  var PAGES_URL = opts.pages || '';
  var LIST_KEY = 'sdiff-pages';
  var pages = null, pageAt = -1;
  var pagesRequest = (function () {
    if (!PAGES_URL) return Promise.resolve(null);
    try {
      var kept = JSON.parse(sessionStorage.getItem(LIST_KEY));
      if (kept && kept.from === PAGES_URL && (pages = usable(kept.pages))) return Promise.resolve(pages);
    } catch (e) { /* no copy to read */ }
    return fetch(PAGES_URL, { credentials: 'same-origin' }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      pages = usable(data && data.pages);
      try { sessionStorage.setItem(LIST_KEY, JSON.stringify({ from: PAGES_URL, pages: pages })); } catch (e) { /* no copy then */ }
      return pages;
    }).catch(function () { return null; });
  })();

  /* ---------------------------------------------------------------- basics */

  function set(words) {
    var o = Object.create(null);
    words.split(' ').forEach(function (w) { o[w] = 1; });
    return o;
  }

  var BLOCK = set('address article aside blockquote caption dd details dialog div dl dt fieldset ' +
    'figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre ' +
    'section summary table tbody td tfoot th thead tr ul');
  var BLOCK_SEL = Object.keys(BLOCK).join(',');
  /* Compared as one unit, never looked into. */
  var ATOM = set('img svg picture video audio iframe canvas object embed math select input textarea button');
  var CONTROL = set('select input textarea button');
  var GENERIC = set('div section article aside span a figure');
  var HEADING = set('h1 h2 h3 h4 h5 h6');
  var LIST = set('ul ol');
  /* Inline formatting that counts as a change when it differs. */
  var FMT = set('a code strong b em i kbd sub sup s mark u var samp abbr');
  /* Left out of both copies before comparing. The heading link only repeats
     the heading's own id. */
  var DROP = 'script,style,noscript,template,link,meta,colgroup,#page-feedback,a.header-link,.sdiff-ui';
  /* Source that another script reads and redraws (diagrams and so on). It is
     compared as text and flagged as a whole; marks inside it would end up in
     that script's input. */
  var OPAQUE = 'pre.mermaid,pre[class*="-source"],[data-sdiff-opaque]';

  var WORD = '[\\p{L}\\p{N}_]+';
  var OTHER = '[^\\s\\p{L}\\p{N}_]';
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var ROOTS = esc(NEW_ROOT) + '|' + esc(OLD_ROOT);
  var RE_TEXT = new RegExp(ROOTS + '|\\s+|' + WORD + '|' + OTHER, 'gu');
  var RE_PRE = new RegExp(ROOTS + '|\\r?\\n|[^\\S\\n]+|' + WORD + '|' + OTHER, 'gu');
  var RE_WORDS = new RegExp(WORD, 'gu');
  var RE_WORDCHAR = /[\p{L}\p{N}_]/u;
  var ORIGIN = new RegExp('^https?://(?:' + esc(location.host) + '|redis\\.io)(?=[/?#]|$)');

  /* Every string that takes part in a comparison becomes a small integer. */
  var ids = new Map();
  function intern(s) {
    var v = ids.get(s);
    if (v === undefined) { v = ids.size + 1; ids.set(s, v); }
    return v;
  }
  var K_WS = intern(' ');
  var K_NL = intern('\n');
  var K_BR = intern('\u0001br');
  var K_ROOT = intern('\u0001root');

  function collapse(s) { return s.replace(/\s+/g, ' ').trim(); }

  /* The two builds differ in their URL prefix and in nothing else that matters,
     so the staging prefix is read as the live one everywhere. */
  function normText(s) {
    return s.indexOf(NEW_ROOT) < 0 ? s : s.split(NEW_ROOT).join(OLD_ROOT);
  }

  function normUrl(u) {
    if (!u) return '';
    u = u.trim().replace(ORIGIN, '');
    if (u.indexOf(NEW_ROOT) === 0) return OLD_ROOT + u.slice(NEW_ROOT.length);
    if (u.indexOf(NEW_BARE) === 0 && /^([?#]|$)/.test(u.slice(NEW_BARE.length))) {
      return OLD_BARE + u.slice(NEW_BARE.length);
    }
    return u;
  }

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + '.' + s.length;
  }

  function make(tag, cls) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  }

  /* ----------------------------------------------------- the two snapshots */

  function pickRoot(doc) {
    return doc.querySelector('main section.prose') || doc.querySelector('main');
  }

  function pairUp(a, b, map) {
    map.set(a, b);
    var x = a.firstChild, y = b.firstChild;
    while (x && y) {
      pairUp(x, y, map);
      x = x.nextSibling;
      y = y.nextSibling;
    }
  }

  function clean(root) {
    var kill = root.querySelectorAll(DROP), i;
    for (i = 0; i < kill.length; i++) kill[i].remove();
    var doc = root.ownerDocument;
    var walker = doc.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
    var comments = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    for (i = 0; i < comments.length; i++) comments[i].remove();
  }

  var liveRoot = pickRoot(document);
  if (!liveRoot) {
    /* A layout with no article to compare, such as the API reference. */
    api.state = 'none';
    api.done = true;
    return;
  }
  var usesProse = liveRoot.localName === 'section';

  /* A reloaded page goes back to where it was. The browser would see to that
     itself, but it does it for the page as it is before the changes are
     marked. That page is shorter, so the browser can stop short of the place,
     and on this site it scrolls there slowly. So the browser is told to
     leave it (scrollRestoration), the place of each page is kept here, and
     "opening the page" goes back to it. What the label said and whether the
     reader was on a change are kept with it, so a reload changes nothing. */
  var PLACE_KEY = 'sdiff-places';
  var back = null, revisit = false;
  try {
    var entry = performance.getEntriesByType('navigation')[0];
    /* A page in a frame has no place of its own: the page around it does. */
    revisit = !EMBED && !!entry && (entry.type === 'reload' || entry.type === 'back_forward');
    var places = JSON.parse(sessionStorage.getItem(PLACE_KEY)) || {};
    if (revisit && location.hash.length < 2) back = places[location.pathname] || null;
    if (!EMBED) {
      /* Only once it is known that the place can be kept. */
      sessionStorage.setItem(PLACE_KEY, JSON.stringify(places));
      history.scrollRestoration = 'manual';
    }
  } catch (e) {
    back = null;
  }
  window.addEventListener('pagehide', function () {
    if (EMBED) return;
    /* With all the pages on this one, the place is kept another way (see
       keepAllPlace()), and this page's own place stays as it was. */
    if (all.on) { keepAllPlace(); return; }
    try {
      var kept = JSON.parse(sessionStorage.getItem(PLACE_KEY)) || {};
      var y = window.pageYOffset, onIt = jump.index >= 0 && Math.abs(y - jump.y) < 3;
      kept[location.pathname] = { y: y, mode: mode, shown: shown, stop: onIt ? jump.index : -1, at: Date.now() };
      var paths = Object.keys(kept);
      if (paths.length > 40) {
        paths.sort(function (x, y) { return kept[x].at - kept[y].at; });
        delete kept[paths[0]];
      }
      sessionStorage.setItem(PLACE_KEY, JSON.stringify(kept));
    } catch (e) { /* storage is blocked, so the browser still does it its own way */ }
  });

  /* Start the request before the clone: the network is the slow part. */
  var request = fetch(OLD_URL, { credentials: 'same-origin' }).then(function (res) {
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  });
  /* Checked later; this keeps an early failure from being reported as unhandled. */
  request.catch(function () {});

  /* This script sits right after </main> and isn't deferred, so the article is
     still exactly what Hugo wrote: deferred scripts and DOMContentLoaded
     handlers haven't run yet. */
  var started = performance.now();
  var newRoot = liveRoot.cloneNode(true);
  var toLive = new WeakMap();
  pairUp(newRoot, liveRoot, toLive);
  clean(newRoot);
  var copied = performance.now();

  /* ------------------------------------------------------------ signatures */

  var atomKeys = new WeakMap();
  function atomKey(el) {
    var k = atomKeys.get(el);
    if (k) return k;
    var name = el.localName;
    if (name === 'img') {
      k = 'img\u0002' + normUrl(el.getAttribute('src')) + '\u0002' + (el.getAttribute('alt') || '');
    } else if (CONTROL[name]) {
      k = name + '\u0002' + collapse(normText(el.textContent)) + '\u0002' +
        (el.getAttribute('value') || '') + '\u0002' + (el.getAttribute('placeholder') || '');
    } else {
      k = name + '\u0002' + hash(normText(el.outerHTML));
    }
    atomKeys.set(el, k);
    return k;
  }

  var KEY_SEL = 'a[href],' + Object.keys(ATOM).join(',') + ',' +
    Object.keys(FMT).filter(function (t) { return t !== 'a'; }).join(',');

  /* Two elements with the same key are the same to a reader: same tag, same
     text, same code (to the character), same link targets, same media and
     the same words in bold, italics or code. */
  function elKey(el) {
    var name = el.localName, i;
    if (ATOM[name]) return intern(atomKey(el));
    var s = name + '\u0003' + collapse(normText(el.textContent));
    var pres = name === 'pre' ? [el] : el.getElementsByTagName('pre');
    for (i = 0; i < pres.length; i++) s += '\u0004' + normText(pres[i].textContent);
    var extra = el.querySelectorAll(KEY_SEL);
    for (i = 0; i < extra.length; i++) {
      var x = extra[i], tag = x.localName;
      if (tag === 'a') s += '\u0005' + normUrl(x.getAttribute('href'));
      else if (ATOM[tag]) s += '\u0005' + atomKey(x);
      else if (x.parentNode.localName !== 'pre') s += '\u0005' + tag + '\u0002' + collapse(x.textContent);
    }
    return intern(s);
  }

  /* ---------------------------------------------------------------- tokens */

  /* Turns inline content into tokens: words, single punctuation marks,
     whitespace, and one token per atom. Outside code, a run of whitespace is
     one space and never counts twice, so re-wrapped Markdown compares equal. */
  function tokenize(nodes, boundary, pre) {
    var out = [], formats = new Map(), afterSpace = true;

    function format(parent) {
      if (pre) return '';
      var f = formats.get(parent);
      if (f === undefined) {
        var parts = [];
        for (var p = parent; p && p !== boundary; p = p.parentNode) {
          var name = p.localName;
          if (name === 'a') {
            if (p.hasAttribute('href')) parts.push('a ' + normUrl(p.getAttribute('href')));
          } else if (FMT[name]) {
            parts.push(name);
          }
        }
        f = parts.reverse().join('>');
        formats.set(parent, f);
      }
      return f;
    }

    function text(node) {
      var s = node.nodeValue, f = format(node.parentNode), re = pre ? RE_PRE : RE_TEXT, m;
      re.lastIndex = 0;
      while ((m = re.exec(s))) {
        var t = m[0], tok;
        if (t === NEW_ROOT || t === OLD_ROOT) {
          tok = { k: K_ROOT, w: 4 };
        } else if (pre && (t === '\n' || t === '\r\n')) {
          tok = { k: K_NL, w: 0, nl: 1 };
        } else if (/^\s/.test(t)) {
          if (pre) {
            tok = { k: intern(t), w: 0, ws: 1 };
          } else {
            if (afterSpace) continue;
            tok = { k: K_WS, w: 0, ws: 1 };
          }
        } else {
          tok = { k: intern(t), w: RE_WORDCHAR.test(t) ? t.length : 0 };
        }
        afterSpace = !!tok.ws;
        tok.n = node;
        tok.s = m.index;
        tok.e = m.index + t.length;
        tok.f = f;
        out.push(tok);
      }
    }

    function walk(node) {
      if (node.nodeType === 3) { text(node); return; }
      if (node.nodeType !== 1) return;
      var name = node.localName;
      if (ATOM[name]) {
        out.push({ k: intern(atomKey(node)), w: 3, atom: 1, n: node, f: format(node.parentNode) });
        afterSpace = false;
        return;
      }
      if (name === 'br') {
        out.push({ k: K_BR, w: 0, atom: 1, n: node, f: '' });
        afterSpace = true;
        return;
      }
      for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
    }

    for (var i = 0; i < nodes.length; i++) walk(nodes[i]);
    if (!pre) while (out.length && out[out.length - 1].ws) out.pop();
    return out;
  }

  function tokenText(t) {
    return t.n.nodeValue.slice(t.s, t.e);
  }

  /* ---------------------------------------------------------------- blocks */

  function isOpaque(el) {
    return el.matches(OPAQUE);
  }

  function isBlockEl(el) {
    var name = el.localName;
    if (BLOCK[name]) return true;
    if (ATOM[name] || name === 'br') return false;
    if (isOpaque(el)) return true;
    /* An inline element that wraps blocks, such as a card that is one link. */
    return !!el.firstElementChild && !!el.querySelector(BLOCK_SEL);
  }

  /* A container's content as a list of blocks. A block is either a block-level
     element, or a "run": the inline nodes that sit between two of them. */
  function blocksOf(el) {
    var out = [], run = null;

    function flush() {
      if (!run) return;
      var tok = tokenize(run, el, false);
      if (tok.length) out.push({ run: run, tok: tok, host: el });
      run = null;
    }

    for (var n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1 && isBlockEl(n)) {
        flush();
        out.push({ el: n });
      } else if (n.nodeType === 1 || n.nodeType === 3) {
        (run || (run = [])).push(n);
      }
    }
    flush();
    return out;
  }

  function keyOf(b) {
    if (b.key) return b.key;
    if (b.el) return (b.key = elKey(b.el));
    var s = '\u0006';
    for (var i = 0; i < b.tok.length; i++) s += b.tok[i].k + '\u0007' + b.tok[i].f + '\u0007';
    return (b.key = intern(s));
  }

  function firstNode(b) {
    return b.el || b.run[0];
  }

  /* ------------------------------------------------------------ similarity */

  /* The first few hundred words are enough to tell two blocks apart. */
  var BAG_LIMIT = 400;

  function bagOf(b) {
    if (b.bag) return b.bag;
    var m = new Map(), n = 0, i;
    function add(w) { m.set(w, (m.get(w) || 0) + 1); n++; }
    if (b.tok) {
      for (i = 0; i < b.tok.length && n < BAG_LIMIT; i++) if (b.tok[i].w) add(b.tok[i].k);
    } else {
      var text = normText(b.el.textContent), word;
      RE_WORDS.lastIndex = 0;
      while (n < BAG_LIMIT && (word = RE_WORDS.exec(text))) add(word[0]);
    }
    return (b.bag = { m: m, n: n });
  }

  /* Share of words two blocks have in common, from 0 to 1. */
  function similarity(a, b) {
    if (a.el && b.el && a.el.id && a.el.id === b.el.id) return 1;
    var A = bagOf(a), B = bagOf(b);
    if (!A.n || !B.n) return A.n === B.n ? 0.5 : 0;
    if (A.m.size > B.m.size) { var t = A; A = B; B = t; }
    var common = 0;
    A.m.forEach(function (count, word) {
      var other = B.m.get(word);
      if (other) common += Math.min(count, other);
    });
    return 2 * common / (A.n + B.n);
  }

  /* A <div> says nothing about what it is; its classes do. Two of them are the
     same kind of thing when they share at least half of their classes. */
  function classAlike(x, y) {
    var a = x.classList, b = y.classList, common = 0;
    if (!a.length && !b.length) return true;
    for (var i = 0; i < a.length; i++) if (b.contains(a[i])) common++;
    return common * 2 >= Math.max(a.length, b.length);
  }

  /* Whether an old and a new block may be one block that was edited. */
  function compatible(a, b) {
    if (!a.el !== !b.el) return false;
    if (!a.el) return true;
    var x = a.el.localName, y = b.el.localName;
    if (x === y) return !GENERIC[x] || classAlike(a.el, b.el);
    return !!((HEADING[x] && HEADING[y]) || (LIST[x] && LIST[y]));
  }

  /* ----------------------------------------------------------------- Myers */

  var MAX_D = 2500;

  /* Longest common subsequence of two integer arrays, as a flat list of
     matched index pairs: [a0, b0, a1, b1, …]. */
  function lcs(a, b) {
    var n = a.length, m = b.length, out = [], pre = 0, suf = 0, i;
    while (pre < n && pre < m && a[pre] === b[pre]) { out.push(pre, pre); pre++; }
    while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
    var N = n - pre - suf, M = m - pre - suf;
    if (N > 0 && M > 0) middle(a, b, pre, N, M, out);
    for (i = suf; i > 0; i--) out.push(n - i, m - i);
    return out;
  }

  function middle(a, b, at, N, M, out) {
    var max = N + M, off = max + 1;
    var V = new Int32Array(2 * max + 3);
    var trace = [], d, k, x, y, found = false;

    for (d = 0; d <= max && !found; d++) {
      /* Too different to be worth aligning: report nothing in common. */
      if (d > MAX_D) return;
      trace.push(V.slice(off - d, off + d + 1));
      for (k = -d; k <= d; k += 2) {
        if (k === -d || (k !== d && V[off + k - 1] < V[off + k + 1])) x = V[off + k + 1];
        else x = V[off + k - 1] + 1;
        y = x - k;
        while (x < N && y < M && a[at + x] === b[at + y]) { x++; y++; }
        V[off + k] = x;
        if (x >= N && y >= M) { found = true; break; }
      }
    }

    var rev = [];
    x = N;
    y = M;
    for (d = trace.length - 1; d >= 0; d--) {
      if (d === 0) {
        while (x > 0 && y > 0) { x--; y--; rev.push(x, y); }
        break;
      }
      var v = trace[d];
      k = x - y;
      var pk = (k === -d || (k !== d && v[k - 1 + d] < v[k + 1 + d])) ? k + 1 : k - 1;
      var px = v[pk + d], py = px - pk;
      while (x > px && y > py) { x--; y--; rev.push(x, y); }
      x = px;
      y = py;
    }
    for (var i = rev.length - 2; i >= 0; i -= 2) out.push(at + rev[i], at + rev[i + 1]);
  }

  /* --------------------------------------------------- pairing what's left */

  /* Between two matches, some old blocks and some new blocks are left over.
     This decides which of them are the same block edited (a pair) and which
     were removed or added outright, keeping their order. */
  function pairGap(D, I, opt) {
    var n = D.length, m = I.length, i, j, s;
    var floor = opt.floor, single = opt.single;
    if (!n || !m || n * m > 40000) return unpaired(D, I);
    if (n === 1 && m === 1) {
      if (compatible(D[0], I[0]) && (single === 0 || similarity(D[0], I[0]) >= single)) {
        return [{ d: D[0], i: I[0] }];
      }
      return unpaired(D, I);
    }
    var W = m + 1;
    var S = new Float64Array((n + 1) * W);
    var P = new Float64Array(n * m);
    for (i = 1; i <= n; i++) {
      for (j = 1; j <= m; j++) {
        s = compatible(D[i - 1], I[j - 1]) ? similarity(D[i - 1], I[j - 1]) : 0;
        if (s < floor) s = 0;
        P[(i - 1) * m + (j - 1)] = s;
        var best = Math.max(S[(i - 1) * W + j], S[i * W + j - 1]);
        if (s > 0 && S[(i - 1) * W + j - 1] + s > best) best = S[(i - 1) * W + j - 1] + s;
        S[i * W + j] = best;
      }
    }
    var rev = [];
    i = n;
    j = m;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0) {
        s = P[(i - 1) * m + (j - 1)];
        if (s > 0 && S[i * W + j] === S[(i - 1) * W + j - 1] + s) {
          rev.push({ d: D[i - 1], i: I[j - 1] });
          i--;
          j--;
          continue;
        }
      }
      if (j > 0 && (i === 0 || S[i * W + j] === S[i * W + j - 1])) { rev.push({ i: I[j - 1] }); j--; }
      else { rev.push({ d: D[i - 1] }); i--; }
    }
    return rev.reverse();
  }

  function unpaired(D, I) {
    var ev = [], i;
    for (i = 0; i < D.length; i++) ev.push({ d: D[i] });
    for (i = 0; i < I.length; i++) ev.push({ i: I[i] });
    return ev;
  }

  /* --------------------------------------------------------- inline diffs */

  function segments(pairs, n, m) {
    var segs = [], a = 0, b = 0, p, last = null;
    for (p = 0; p < pairs.length; p += 2) {
      var x = pairs[p], y = pairs[p + 1];
      if (x > a || y > b) {
        segs.push({ eq: false, a0: a, a1: x, b0: b, b1: y });
        last = null;
      }
      if (last) { last.a1 = x + 1; last.b1 = y + 1; }
      else { last = { eq: true, a0: x, a1: x + 1, b0: y, b1: y + 1 }; segs.push(last); }
      a = x + 1;
      b = y + 1;
    }
    if (a < n || b < m) segs.push({ eq: false, a0: a, a1: n, b0: b, b1: m });
    return segs;
  }

  /* A word diff happily matches a stray "and" or comma in the middle of a
     rewritten sentence, which chops one edit into confetti. A match is folded
     into the edits around it when it is small next to both of them (at most
     half their size), and always when it is only whitespace. Never across a
     line break in code, and never when it would only turn two additions (or
     two removals) into a fake replacement. */
  function tidy(segs, O, oa, N, na) {
    function size(g) {
      return Math.max(weightOf(O, oa + g.a0, oa + g.a1), weightOf(N, na + g.b0, na + g.b1));
    }
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 1; i < segs.length - 1; i++) {
        var E = segs[i], L = segs[i - 1], R = segs[i + 1];
        if (!E.eq || L.eq || R.eq) continue;
        var weight = 0, blank = true, lineBreak = false;
        for (var j = E.b0; j < E.b1; j++) {
          var t = N[na + j];
          weight += t.w;
          if (!t.ws) blank = false;
          if (t.nl) lineBreak = true;
        }
        if (lineBreak) continue;
        var removes = L.a1 > L.a0 || R.a1 > R.a0, adds = L.b1 > L.b0 || R.b1 > R.b0;
        if (blank || (removes && adds && weight * 2 <= Math.min(size(L), size(R)))) {
          segs.splice(i - 1, 3, { eq: false, a0: L.a0, a1: R.a1, b0: L.b0, b1: R.b1 });
          changed = true;
          i--;
        }
      }
    }
    return segs;
  }

  function linkOf(tok) {
    for (var p = tok.n.parentNode; p && p.nodeType === 1 && !BLOCK[p.localName]; p = p.parentNode) {
      if (p.localName === 'a' && p.hasAttribute('href')) return normText(p.getAttribute('href'));
    }
    return null;
  }

  var STYLE_NAMES = {
    strong: 'bold', b: 'bold', em: 'italic', i: 'italic', code: 'code', kbd: 'keyboard key',
    sub: 'subscript', sup: 'superscript', s: 'struck through', mark: 'highlighted', u: 'underlined',
    'var': 'variable', samp: 'sample output', abbr: 'abbreviation'
  };

  function styleOf(f) {
    var names = [];
    f.split('>').forEach(function (p) {
      var name = STYLE_NAMES[p];
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    return names.length ? names.join(', ') : 'plain text';
  }

  /* What to say about words that kept their text but not their link or look. */
  function describeFormat(o, t) {
    var a = linkOf(o), b = linkOf(t);
    if (a !== b) {
      if (a === null) return 'Link added';
      if (b === null) return 'Link removed. It pointed to ' + a;
      return 'Link target changed.\nBefore: ' + a + '\nNow: ' + b;
    }
    return 'Formatting changed.\nBefore: ' + styleOf(o.f) + '\nNow: ' + styleOf(t.f);
  }

  function weightOf(T, a, b) {
    var w = 0;
    for (var i = a; i < b; i++) w += T[i].w;
    return w;
  }

  /* Compares O[oa..ob) with N[na..nb) and adds what it finds to `res`:
       res.ins  [from, to)            new tokens that were added
       res.del  [before, from, to)    old tokens that were removed, and the new
                                      token they sat in front of
       res.fmt  [from, to, note]      same words, different link or formatting */
  function diffTokens(O, oa, ob, N, na, nb, pre, res) {
    var ka = [], kb = [], i;
    for (i = oa; i < ob; i++) ka.push(O[i].k);
    for (i = na; i < nb; i++) kb.push(N[i].k);
    var segs = tidy(segments(lcs(ka, kb), ob - oa, nb - na), O, oa, N, na);

    if (!pre) {
      /* Too little left in common to read as an edit: show it as a rewrite. */
      var kept = 0;
      for (i = 0; i < segs.length; i++) if (segs[i].eq) kept += weightOf(N, na + segs[i].b0, na + segs[i].b1);
      var size = Math.max(weightOf(O, oa, ob), weightOf(N, na, nb));
      if (size > 0 && kept < size * 0.3 && segs.length > 1) {
        segs = [{ eq: false, a0: 0, a1: ob - oa, b0: 0, b1: nb - na }];
      }
      if (segs.length === 1 && !segs[0].eq && ob > oa && nb > na) res.rewrite = true;
    }

    for (i = 0; i < segs.length; i++) {
      var g = segs[i];
      if (!g.eq) {
        if (g.a1 > g.a0) res.del.push([na + g.b0, oa + g.a0, oa + g.a1]);
        if (g.b1 > g.b0) res.ins.push([na + g.b0, na + g.b1]);
        continue;
      }
      if (pre) continue;
      /* Same words on both sides: look for a different link or formatting,
         and group neighbours that changed in the same way. */
      var start = -1, end = -1, was = null;
      for (var j = 0; j <= g.b1 - g.b0; j++) {
        var at = na + g.b0 + j, o = O[oa + g.a0 + j], t = N[at];
        var last = j === g.b1 - g.b0;
        if (!last && t.ws) continue;
        var differs = !last && o.f !== t.f;
        if (start >= 0 && (!differs || o.f !== was.f || t.f !== N[start].f)) {
          /* A full stop that moved out of a code span isn't worth a flag. */
          if (weightOf(N, start, end)) res.fmt.push([start, end, describeFormat(was, N[start])]);
          start = -1;
        }
        if (differs) {
          if (start < 0) { start = at; was = o; }
          end = at + 1;
        }
      }
    }
  }

  function emptyResult() {
    return { ins: [], del: [], fmt: [], rewrite: false };
  }

  function isEmpty(res) {
    return !res.ins.length && !res.del.length && !res.fmt.length;
  }

  function linesOf(T) {
    var out = [], a = 0, s = '';
    for (var i = 0; i < T.length; i++) {
      s += T[i].k + ',';
      if (T[i].nl || i === T.length - 1) {
        out.push({ a: a, b: i + 1, key: intern('\u0008' + s), tok: T.slice(a, i + 1) });
        a = i + 1;
        s = '';
      }
    }
    return out;
  }

  /* Code is compared line by line first, then word by word inside the lines
     that were edited. A line with little in common with its neighbour is shown
     as one line removed and one added, the way a code review shows it. */
  function diffLines(O, N) {
    var LO = linesOf(O), LN = linesOf(N), res = emptyResult();
    var ka = LO.map(function (l) { return l.key; });
    var kb = LN.map(function (l) { return l.key; });
    var m = lcs(ka, kb), ai = 0, bi = 0, p, i;
    for (p = 0; p <= m.length; p += 2) {
      var ma = p < m.length ? m[p] : LO.length;
      var mb = p < m.length ? m[p + 1] : LN.length;
      if (ma > ai || mb > bi) {
        var ev = pairGap(LO.slice(ai, ma), LN.slice(bi, mb), { floor: 0.5, single: 0.4 });
        var pos = mb < LN.length ? LN[mb].a : N.length;
        for (i = ev.length - 1; i >= 0; i--) {
          ev[i].p = pos;
          if (ev[i].i) pos = ev[i].i.a;
        }
        for (i = 0; i < ev.length; i++) {
          var e = ev[i];
          if (e.d && e.i) diffTokens(O, e.d.a, e.d.b, N, e.i.a, e.i.b, true, res);
          else if (e.d) res.del.push([e.p, e.d.a, e.d.b]);
          else res.ins.push([e.i.a, e.i.b]);
        }
      }
      ai = ma + 1;
      bi = mb + 1;
    }
    return res;
  }

  /* ----------------------------------------------------------- tree diff */

  var edits = { removed: [], added: [], inline: [], opaque: [], notes: [] };

  function codeOf(pre) {
    var c = pre.firstElementChild;
    return c && c.localName === 'code' && pre.children.length === 1 ? c : pre;
  }

  /* The functions below return whether the two sides had anything in common.
     A pair with nothing in common isn't an edit, it's one block replaced by
     another, and it reads better shown that way. */

  function diffPre(o, n) {
    var bo = codeOf(o), bn = codeOf(n);
    var O = tokenize(bo.childNodes, bo, true), N = tokenize(bn.childNodes, bn, true);
    var res = diffLines(O, N);
    if (!isEmpty(res)) edits.inline.push({ O: O, N: N, res: res, host: bn, oldHost: bo, pre: true, last: null });
    return true;
  }

  function diffRun(a, b) {
    var res = emptyResult();
    diffTokens(a.tok, 0, a.tok.length, b.tok, 0, b.tok.length, false, res);
    if (!isEmpty(res)) {
      edits.inline.push({
        O: a.tok, N: b.tok, res: res, host: b.host, oldHost: a.host, pre: false,
        last: b.run[b.run.length - 1]
      });
    }
    return !res.rewrite;
  }

  function diffEl(o, n) {
    if (isOpaque(o) || isOpaque(n)) { edits.opaque.push({ el: n, old: o }); return true; }
    if (o.localName === 'pre' && n.localName === 'pre') return diffPre(o, n);
    var common = diffBlocks(blocksOf(o), blocksOf(n), n);
    if (common && o.localName !== n.localName) {
      var note;
      if (HEADING[n.localName]) {
        note = 'The heading level changed from ' + o.localName.charAt(1) + ' to ' + n.localName.charAt(1) + '.';
      } else {
        note = n.localName === 'ol' ? 'This bulleted list is now a numbered list.' : 'This numbered list is now a bulleted list.';
      }
      edits.notes.push({ el: n, note: note });
    }
    return common;
  }

  function mark() {
    return [edits.removed.length, edits.added.length, edits.inline.length, edits.opaque.length, edits.notes.length];
  }

  function rollBack(m) {
    edits.removed.length = m[0];
    edits.added.length = m[1];
    edits.inline.length = m[2];
    edits.opaque.length = m[3];
    edits.notes.length = m[4];
  }

  /* Compares a block with the block it was paired with. `keep` holds the pair
     together whatever happens (table cells, to keep the columns lined up). */
  function diffPair(a, b, host, keep) {
    if (!a.el) return diffRun(a, b);
    var m = mark();
    var common = diffEl(a.el, b.el);
    if (!common && !keep) {
      rollBack(m);
      edits.removed.push({ b: a, host: host, ref: firstNode(b) });
      edits.added.push({ b: b });
    }
    return common;
  }

  function diffGap(D, I, host, next) {
    if (!D.length && !I.length) return false;
    var ev = pairGap(D, I, { floor: 0.4, single: 0 });
    var ref = next ? firstNode(next) : null, common = false, i;
    for (i = ev.length - 1; i >= 0; i--) {
      ev[i].ref = ref;
      if (ev[i].i) ref = firstNode(ev[i].i);
    }
    for (i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e.d && e.i) { if (diffPair(e.d, e.i, host, false)) common = true; }
      else if (e.d) edits.removed.push({ b: e.d, host: host, ref: e.ref });
      else edits.added.push({ b: e.i });
    }
    return common;
  }

  function diffBlocks(A, B, host) {
    var ka = A.map(keyOf), kb = B.map(keyOf), m, i, common = false;
    /* Same number of cells: keep the columns lined up. */
    var cells = host.localName === 'tr' && A.length === B.length;
    if (cells) {
      m = [];
      for (i = 0; i < A.length; i++) m.push(i, i);
    } else {
      m = lcs(ka, kb);
    }
    var ai = 0, bi = 0;
    for (var p = 0; p <= m.length; p += 2) {
      var ma = p < m.length ? m[p] : A.length;
      var mb = p < m.length ? m[p + 1] : B.length;
      if (diffGap(A.slice(ai, ma), B.slice(bi, mb), host, mb < B.length ? B[mb] : null)) common = true;
      if (p < m.length) {
        if (ka[ma] === kb[mb]) common = true;
        else if (compatible(A[ma], B[mb])) { if (diffPair(A[ma], B[mb], host, cells)) common = true; }
        else diffGap([A[ma]], [B[mb]], host, mb + 1 < B.length ? B[mb + 1] : null);
      }
      ai = ma + 1;
      bi = mb + 1;
    }
    return common;
  }

  /* ----------------------------------------------------------- applying */

  var SCRUB = ['id', 'name', 'for', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'tabindex', 'accesskey'];

  /* A copy of old content must not answer to the page's scripts or styles
     that look things up by id, and must not do anything when clicked. */
  function scrub(root) {
    if (root.nodeType !== 1) return root;
    var all = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
    for (var i = 0; i < all.length; i++) {
      var el = all[i], j;
      for (j = 0; j < SCRUB.length; j++) el.removeAttribute(SCRUB[j]);
      for (j = el.attributes.length - 1; j >= 0; j--) {
        if (/^on/i.test(el.attributes[j].name)) el.removeAttribute(el.attributes[j].name);
      }
      if (CONTROL[el.localName]) el.setAttribute('disabled', '');
    }
    return root;
  }

  function buildGhost(b) {
    var g, i;
    if (b.el) {
      g = scrub(document.importNode(b.el, true));
    } else {
      g = make('del', 'sdiff-ghost-inline');
      for (i = 0; i < b.run.length; i++) g.appendChild(scrub(document.importNode(b.run[i], true)));
    }
    g.classList.add('sdiff-ghost', 'sdiff-m');
    return g;
  }

  /* Removed inline text. The words live in a data attribute and CSS draws
     them, so they never become part of the page's own text. */
  function buildDel(e, oa, ob, block) {
    var del = make('del', 'sdiff-del sdiff-m' + (block ? ' sdiff-del-block' : ''));
    var O = e.O, holder = null, parent = null;
    for (var i = oa; i < ob; i++) {
      var t = O[i];
      if (t.atom) {
        var copy = scrub(document.importNode(t.n, true));
        copy.classList.add('sdiff-atom');
        del.appendChild(copy);
        holder = null;
        continue;
      }
      if (!holder || t.n.parentNode !== parent) {
        parent = t.n.parentNode;
        holder = make('span');
        holder.setAttribute('data-sdiff-t', '');
        var top = holder;
        if (!e.pre) {
          for (var p = parent; p && p !== e.oldHost; p = p.parentNode) {
            if (!FMT[p.localName]) continue;
            var shell = scrub(document.importNode(p, false));
            shell.appendChild(top);
            top = shell;
          }
        }
        del.appendChild(top);
      }
      holder.setAttribute('data-sdiff-t', holder.getAttribute('data-sdiff-t') + tokenText(t));
    }
    return del;
  }

  /* Puts `node` right before `ref`. With `lift`, it first steps out of any
     inline element that `ref` is the very start of, so removed text isn't
     drawn inside the link or code span that follows it. */
  function insertBefore(node, ref, limit, lift) {
    while (lift && !ref.previousSibling && ref.parentNode && ref.parentNode !== limit &&
           ref.parentNode.nodeType === 1 && !isBlockEl(ref.parentNode)) {
      ref = ref.parentNode;
    }
    ref.parentNode.insertBefore(node, ref);
  }

  var wrappers = new WeakSet();

  /* When everything inside an inline element was added, mark the element and
     not its text. "Before" then hides the whole thing, not an empty code box
     or link, and an added line of code is tinted from edge to edge. */
  function lift(el, host) {
    for (;;) {
      var p = el.parentNode, c;
      if (!p || p === host || p.nodeType !== 1 || !el.classList.contains('sdiff-ins') || isBlockEl(p)) return;
      for (c = p.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1 || !c.classList.contains('sdiff-ins')) return;
      }
      for (c = p.firstChild; c;) {
        var next = c.nextSibling;
        if (wrappers.has(c)) {
          while (c.firstChild) p.insertBefore(c.firstChild, c);
          c.remove();
        } else if (!ATOM[c.localName]) {
          c.classList.remove('sdiff-ins', 'sdiff-m');
        }
        c = next;
      }
      p.classList.add('sdiff-ins', 'sdiff-m');
      el = p;
    }
  }

  function applyInline(e, at) {
    var N = e.N, res = e.res, i, t, made = [];
    var host = at(e.host);
    if (!host) return false;

    /* Check everything first, so a page that another script has rebuilt gets
       one plain "this changed" mark instead of half an edit. */
    var live = new Array(N.length);
    for (i = 0; i < N.length; i++) {
      t = N[i];
      var node = at(t.n);
      if (!node || (!t.atom && node.nodeValue !== t.n.nodeValue)) return false;
      live[i] = node;
    }

    var ranges = {}, dels = {}, points = {}, p;
    for (i = 0; i < res.ins.length; i++) { ranges[res.ins[i][0]] = { to: res.ins[i][1], cls: 'sdiff-ins' }; points[res.ins[i][0]] = 1; }
    for (i = 0; i < res.fmt.length; i++) { ranges[res.fmt[i][0]] = { to: res.fmt[i][1], cls: 'sdiff-fmt', note: res.fmt[i][2] }; points[res.fmt[i][0]] = 1; }
    for (i = 0; i < res.del.length; i++) { p = res.del[i][0]; (dels[p] || (dels[p] = [])).push(res.del[i]); points[p] = 1; }

    var order = Object.keys(points).map(Number).sort(function (a, b) { return b - a; });
    var block = res.rewrite && !e.pre && weightOf(e.O, 0, e.O.length) > 60;

    /* Right to left, so the offsets of everything still to do stay valid. */
    for (var q = 0; q < order.length; q++) {
      p = order[q];
      var first = null, r = ranges[p];

      if (r) {
        /* Wrap the range one text node at a time, last one first. */
        var j = r.to - 1;
        while (j >= p) {
          t = N[j];
          var el;
          if (t.atom) {
            el = live[j];
            el.classList.add(r.cls, 'sdiff-m');
            if (r.note) el.setAttribute('data-sdiff-note', r.note);
            j--;
          } else {
            var from = j;
            while (from > p && !N[from - 1].atom && N[from - 1].n === t.n) from--;
            var textNode = live[j], start = N[from].s, end = t.e;
            if (end < textNode.length) textNode.splitText(end);
            var piece = start > 0 ? textNode.splitText(start) : textNode;
            el = make(r.cls === 'sdiff-ins' ? 'ins' : 'span', r.cls + ' sdiff-m');
            if (r.note) el.setAttribute('data-sdiff-note', r.note);
            piece.parentNode.insertBefore(el, piece);
            el.appendChild(piece);
            wrappers.add(el);
            j = from - 1;
          }
          if (r.cls === 'sdiff-ins') made.push(el);
          first = el;
        }
      }

      if (dels[p]) {
        var ref;
        if (p >= N.length) ref = null;
        else if (first) ref = first;
        else if (N[p].atom || N[p].s === 0) ref = live[p];
        else ref = live[p].splitText(N[p].s);
        for (i = 0; i < dels[p].length; i++) {
          var from0 = dels[p][i][1], to0 = dels[p][i][2];
          var del = buildDel(e, from0, to0, block);
          if (ref) {
            /* In code, only a whole removed line leaves the line it is on.
               A removed word stays put, next to the word that replaced it. */
            insertBefore(del, ref, host, !e.pre || !!e.O[to0 - 1].nl);
          } else {
            var last = e.last && at(e.last);
            if (last && last.parentNode) last.parentNode.insertBefore(del, last.nextSibling);
            else host.appendChild(del);
          }
        }
      }
    }
    for (i = 0; i < made.length; i++) if (made[i].parentNode) lift(made[i], host);
    return true;
  }

  /* A change with no finer detail to show gets a frame and a line above it
     that says what happened. */
  function flag(el, note) {
    if (el.classList.contains('sdiff-changed')) return null;
    el.classList.add('sdiff-changed', 'sdiff-m');
    if (!el.isConnected) return null;
    var line = make('div', 'sdiff-ui sdiff-note sdiff-flag');
    line.setAttribute('role', 'note');
    line.textContent = note;
    el.parentNode.insertBefore(line, el);
    return line;
  }

  /* The nearest thing a reader can actually see for a node that a script has
     hidden or replaced. */
  function visibleNear(node, at) {
    var first = null, depth = 0;
    for (var n = node; n && n !== newRoot && depth < 4; n = n.parentNode, depth++) {
      var live = at(n);
      if (!live || live.nodeType !== 1) continue;
      if (!first) first = live;
      if (live.getClientRects().length) return live;
      var next = live.nextElementSibling;
      if (next && next.getClientRects().length) return next;
    }
    return first;
  }

  /* A Mermaid diagram is drawn by the page from its source, so the old source
     can be drawn the same way. This borrows the copy of Mermaid that the page
     has already loaded, by importing the same address again. If anything goes
     wrong, the diagram simply stays flagged. */
  function drawOldDiagram(el, line, source) {
    var scripts = document.querySelectorAll('script[type="module"]'), url = null, i;
    for (i = 0; i < scripts.length && !url; i++) {
      var m = /import\s+mermaid\s+from\s+['"]([^'"]+)['"]/.exec(scripts[i].textContent);
      if (m) url = m[1];
    }
    if (!url || !el.matches('pre.mermaid')) return;
    import(url).then(function (mod) {
      return mod.default.render('sdiff-diagram-' + Math.random().toString(36).slice(2), source);
    }).then(function (drawn) {
      if (!el.isConnected || !drawn || !drawn.svg) return;
      var ghost = scrub(el.cloneNode(false));
      ghost.className = 'mermaid sdiff-ghost sdiff-m';
      /* Mermaid draws every .mermaid element when the page has loaded, and
         leaves alone the ones with this attribute. Without it, a page whose
         load comes after this drawing gets the drawing read as a diagram's
         source, and an error picture in its place. */
      ghost.setAttribute('data-processed', 'true');
      ghost.innerHTML = drawn.svg;
      el.parentNode.insertBefore(ghost, el);
      el.classList.remove('sdiff-changed');
      el.classList.add('sdiff-added');
      line.textContent = 'This diagram changed. The old one is shown first, then the new one.';
      refreshCount();
    }).catch(function () { /* keep the flag */ });
  }

  /* `at` maps a node of the clean clone to the node to change: the real page,
     or (when checking the result) a second clone. */
  function applyAll(at, onPage) {
    var i, e, target, count = 0;

    /* Removed blocks first, while every reference node is still where the
       comparison saw it. */
    for (i = 0; i < edits.removed.length; i++) {
      e = edits.removed[i];
      var host = at(e.host), ref = e.ref && at(e.ref);
      if (!host) continue;
      var ghost = buildGhost(e.b);
      if (ref && ref.parentNode) ref.parentNode.insertBefore(ghost, ref);
      else host.appendChild(ghost);
      count++;
    }

    for (i = 0; i < edits.added.length; i++) {
      e = edits.added[i];
      if (e.b.el) {
        target = at(e.b.el);
        if (target) { target.classList.add('sdiff-added', 'sdiff-m'); count++; }
        continue;
      }
      var nodes = e.b.run.map(at).filter(Boolean);
      if (!nodes.length || !nodes[0].parentNode) continue;
      if (nodes.length === 1 && nodes[0].nodeType === 1) {
        nodes[0].classList.add('sdiff-ins', 'sdiff-m');
      } else {
        var wrap = make('ins', 'sdiff-ins sdiff-m');
        nodes[0].parentNode.insertBefore(wrap, nodes[0]);
        for (var j = 0; j < nodes.length; j++) wrap.appendChild(nodes[j]);
      }
      count++;
    }

    for (i = 0; i < edits.inline.length; i++) {
      e = edits.inline[i];
      if (applyInline(e, at)) { count++; continue; }
      target = visibleNear(e.host, at);
      if (target) { flag(target, 'Something changed in this part. Open the live page to compare the two.'); count++; }
    }

    for (i = 0; i < edits.opaque.length; i++) {
      target = visibleNear(edits.opaque[i].el, at);
      if (!target) continue;
      var line = flag(target, 'This diagram or widget changed. Open the live page to see the old one.');
      if (onPage && line) drawOldDiagram(target, line, edits.opaque[i].old.textContent);
      count++;
    }

    for (i = 0; i < edits.notes.length; i++) {
      target = at(edits.notes[i].el);
      if (target) { flag(target, edits.notes[i].note); count++; }
    }
    return count;
  }

  /* ------------------------------------------------------------- checking */

  /* Debug only (?sdiff-debug). Applies the edits to a spare clone and checks
     the two promises the marks make: without the removed content the text is
     the branch's, and without the added content it is the live page's. */
  function verify(oldRoot) {
    var spare = newRoot.cloneNode(true), map = new WeakMap();
    pairUp(newRoot, spare, map);
    applyAll(function (n) { return map.get(n) || null; }, false);
    /* A block that is only flagged as a whole can't be rebuilt from marks. */
    var before0 = spare.cloneNode(true), map0 = new WeakMap();
    pairUp(spare, before0, map0);
    edits.opaque.forEach(function (e) {
      var el = map0.get(map.get(e.el));
      if (el) el.textContent = e.old.textContent;
    });

    function strip(s) { return normText(s).replace(/\s+/g, ''); }
    function without(sel, fill) {
      var c = (fill ? before0 : spare).cloneNode(true), kill = c.querySelectorAll(sel), i;
      for (i = 0; i < kill.length; i++) kill[i].remove();
      if (fill) {
        var holders = c.querySelectorAll('[data-sdiff-t]');
        for (i = 0; i < holders.length; i++) holders[i].textContent = holders[i].getAttribute('data-sdiff-t');
      }
      return strip(c.textContent);
    }
    function firstDifference(a, b) {
      var i = 0;
      while (i < a.length && i < b.length && a.charAt(i) === b.charAt(i)) i++;
      return { at: i, got: a.slice(Math.max(0, i - 60), i + 60), want: b.slice(Math.max(0, i - 60), i + 60) };
    }

    var after = without('.sdiff-ghost,.sdiff-del', false), wantAfter = strip(newRoot.textContent);
    var before = without('.sdiff-ins,.sdiff-added', true), wantBefore = strip(oldRoot.textContent);
    return {
      afterOk: after === wantAfter,
      beforeOk: before === wantBefore,
      afterDiff: after === wantAfter ? null : firstDifference(after, wantAfter),
      beforeDiff: before === wantBefore ? null : firstDifference(before, wantBefore)
    };
  }

  /* ------------------------------------------------------------------- UI */

  var bar, barBox, barMain, countEl, countSlot, countLong, countShort, reserved = 0;
  /* Makes the bar's box as tall as the page is above the footer, now (see
     keepOffFooter()). Null until the bar is built, and on a page with no
     footer. */
  var fitBox = null;
  var modeButtons = {}, navButtons = [], tip;
  var mode = 'changes';
  var jump = { index: -1, y: -1 };
  /* "Show all on one page" (see "all the pages on one page"): whether every
     page of the branch is on this one now, a record for each of those pages
     once the view has been opened, and which of them is being read. */
  var all = { on: false, secs: null, cur: -1 };
  /* "Side by side" (see "side by side"): whether it is on, its two frames
     once it has been opened, which of them the reader scrolls, and the
     change that the arrows last went to with where that left the branch's
     frame. */
  var side = { on: false, el: null, panes: null, lead: 'new', at: -1, y: -1, rec: null, landed: false, pairs: null, spots: null };
  var sideBtn = null;
  /* The live page as the site sent it, once it has arrived: what "Side by
     side" puts beside this page. */
  var liveHtml = null;
  /* Holds the bar where it is in the window, or lets it go (see
     keepOffFooter()). Null when the bar never moves. */
  var pinBar = null;

  /* The choice lasts for the tab, so moving between staging pages keeps it,
     and a link opened from a pull request always starts on "Changes". */
  try {
    var saved = sessionStorage.getItem(MODE_KEY);
    if (MODES.indexOf(saved) >= 0) mode = saved;
  } catch (e) { /* storage is blocked: keep the default */ }
  /* A frame of "Side by side" has a mode of its own, which the page around
     it names: only what its side of the comparison has, with its marks. */
  if (EMBED && EMBED.mode) mode = EMBED.mode;

  /* "Hide unchanged" (see "hiding what didn't change"): whether it is on,
     its button, the stretches of the page that are folded away, and the
     blocks that the reader has brought back, which stay until the switch is
     turned on again (`touched`: there are some). It is on when a page opens,
     so a review starts on the changes. Turned off, it stays off for the tab,
     as the mode lasts for the tab. A frame of "Side by side" takes it from
     the page around it, and folds with it (see sideFold()). `told` is on
     while the frame does what that page tells it, and has nothing to tell
     it back. */
  var FOLD_KEY = 'sdiff-fold', FOLD_ATTR = 'data-sdiff-fold';
  var FOLD_TITLE = 'Hide unchanged: show only the changes and the text around them';
  var fold = { on: true, btn: null, runs: [], byEl: new WeakMap(), open: new WeakSet(), laid: false, blind: false, plain: null, target: null, trail: null, told: false, touched: false };
  if (SIDE) {
    fold.on = EMBED.folded();
  } else {
    try {
      fold.on = sessionStorage.getItem(FOLD_KEY) !== 'off';
    } catch (e) { /* storage is blocked: it stays on */ }
  }

  /* ----------------------------------------------------- keeping the place --
     A mode adds and removes content above the reader, so on its own the page
     would jump to another part of the text. One block is held where it is on
     screen instead. */

  var MODE_ATTR = 'data-sdiff-mode';
  /* What each mode hides. */
  var HIDES = {
    changes: '',
    before: '.sdiff-ins,.sdiff-added,.sdiff-note',
    after: '.sdiff-ghost,.sdiff-del,.sdiff-note',
    side: '.sdiff-ghost,.sdiff-del'
  };
  /* A block with less than this much of it in view doesn't count as in view. */
  var SLIVER = 4;

  /* The browser's scroll anchoring moves the page when content above the
     reader changes height. Where the script places the page itself, that
     would move it a second time, so it is switched off for as long. It has
     to be off on the root and on body: the chat widget on redis.io makes
     body the element that scrolls. Calls nest. */
  var unanchored = 0;
  function anchor(on) {
    unanchored += on ? -1 : 1;
    [document.documentElement, document.body].forEach(function (el) {
      el.style.overflowAnchor = unanchored > 0 ? 'none' : '';
    });
  }

  /* The lower edge of the site header when it stays on screen, else 0. */
  function headerBottom() {
    var header = document.querySelector('body > header');
    if (!header || getComputedStyle(header).position === 'static') return 0;
    return Math.max(0, header.getBoundingClientRect().bottom);
  }

  /* --------------------------------------------------------- the window --
     Where the reader is, and how to move them. On a page of its own that is
     the window: how far it is scrolled, and what of it the site's header
     leaves. The script asks `view` and not the window, because the same
     script also runs in two other places (see "all the pages on one page"):
     - in a frame that never scrolls, inside a page that does. The page that
       holds the frame says where the window is over the frame;
     - on a page that shows all the branch's pages. The other pages are
       above and below this one and change height as they load, so this
       page's places are counted from the top of its own article.

     y()       how far the reader is down this page
     base()    what a place in the window is short of a place on this page
     to(y)     puts the reader at y
     by(d)     moves the reader by d
     top()     where the window starts to show this page, under the header
     bottom()  where it stops
     line()    where the arrows put a change, as a place in the window
     lead()    the same, as a distance from the top of the window
     off()     how far this document's window starts below the real one
     clamp(y)  the nearest y that to() may go to
     height()  how tall this page is, to tell one layout of it from another
     listen(f) calls f when the reader scrolls

     The places that top(), bottom() and line() give are in the coordinates
     that getBoundingClientRect() gives in this document. */

  /* Where the arrows put a change: clear of the header, a little way down. */
  function ownLead() {
    return Math.max(headerBottom() + 32, window.innerHeight * 0.22);
  }

  /* Not so far that the site's footer comes into view: the bar would leave
     the bottom of the window to stay above the footer (see keepOffFooter()),
     from under the pointer that pressed the arrow. A change near the end of
     the page is then lower in the window than the others, and still in
     view. */
  function ownClamp(y) {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var foot = document.querySelector('body > footer');
    if (foot) max = Math.min(max, Math.floor(foot.getBoundingClientRect().top + window.pageYOffset - window.innerHeight));
    return Math.max(0, Math.min(max, y));
  }

  function onScroll(fn) {
    window.addEventListener('scroll', fn, { passive: true });
  }

  /* When the script last moved the window itself. A scroll that comes some
     time after that is the reader's (see watchAll()). */
  var movedAt = 0;
  function moveTo(y) {
    movedAt = performance.now();
    window.scrollTo({ top: y, behavior: 'instant' });
  }
  function moveBy(d) {
    movedAt = performance.now();
    window.scrollBy({ top: d, behavior: 'instant' });
  }

  var pageView = {
    y: function () { return window.pageYOffset; },
    base: function () { return window.pageYOffset; },
    to: moveTo,
    by: moveBy,
    top: headerBottom,
    bottom: function () { return window.innerHeight; },
    line: ownLead,
    lead: ownLead,
    off: function () { return 0; },
    clamp: ownClamp,
    height: function () { return document.documentElement.scrollHeight; },
    listen: onScroll
  };

  /* A frame of "Side by side" scrolls itself, so its window is its own. */
  var view = EMBED && EMBED.view ? EMBED.view : pageView;

  /* A block that its row centers or pushes down, such as the icon of a note.
     It moves when its neighbors change height, so it can't be held. */
  function floats(el) {
    var p = el.parentElement, ps = p && getComputedStyle(p);
    if (!ps || !/flex|grid/.test(ps.display) || /^column/.test(ps.flexDirection)) return false;
    var align = getComputedStyle(el).alignSelf;
    if (align === 'auto' || align === 'normal') align = ps.alignItems;
    return /center|end/.test(align);
  }

  /* Inside a block that crosses the top of the window: the first element that
     starts in view, such as a line of code or a link. Holding that one is more
     exact when words or lines above it come and go. */
  function refine(block, hides, top, bottom) {
    var all = block.getElementsByTagName('*');
    var folded = document.documentElement.hasAttribute(FOLD_ATTR);
    for (var i = 0; i < all.length && i < 5000; i++) {
      var r = all[i].getClientRects()[0];
      if (!r || r.top < top) continue;
      if (r.top >= bottom) break;
      /* A row that is folded away has a place on the page, and no height. */
      if (folded && all[i].closest('.sdiff-folded')) continue;
      if (!hides || !all[i].closest(hides)) return all[i];
    }
    return block;
  }

  /* Picks what to hold still while the mode changes from `from` to `next`.
     It has to be something that `next` shows too. A block here is one that
     holds text and no other block: a paragraph, a list item, a table cell.
     - The first block that starts in view.
     - If a block between the top of the window and that one is about to
       appear or go, the block that crosses the top of the window instead.
       What the reader sees above a change then stays, and the change swaps
       in place below it.
     - If nothing in view will stay, the place where it would be: the first
       block that takes its place, else the nearest block after or before
       it. That one is brought to where the arrows put a change.
     Returns which edge of which element goes at which height. */
  function findPlace(from, next) {
    return placeFor(HIDES[next], HIDES[from]);
  }

  /* The same for any change of what shows: `hides` is what is about to go,
     and `hidden` is what doesn't show now and is about to. */
  function placeFor(hides, hidden) {
    var top = view.top(), bottom = view.bottom();
    var first = null, cross = null, after = null, before = null, comes = null;
    var inView = false, between = false;

    /* Goes through the blocks in reading order. Returns whether `parent`
       has any. */
    function walk(parent) {
      var blocks = false;
      for (var c = parent.firstElementChild; c; c = c.nextElementSibling) {
        if (!isBlockEl(c)) continue;
        blocks = true;
        if (first || after) break;
        var stays = !hides || !c.matches(hides);
        var r = c.getBoundingClientRect();
        if (r.height < 1) {
          /* Not showing now. If `next` shows it, this is where it appears. */
          if (stays && hidden && c.matches(hidden)) {
            if (inView) between = true;
            if (!comes) comes = c;
          }
        } else if (r.bottom <= top + SLIVER) {
          if (stays) { before = c; comes = null; }
        } else if (r.top >= bottom) {
          if (stays) after = c;
        } else {
          inView = true;
          if (!stays) between = true;
          else if (!walk(c) && !floats(c)) {
            if (r.top >= top) first = c;
            else cross = c;
          }
        }
      }
      return blocks;
    }
    walk(liveRoot);

    var el = first && !between ? first : cross ? refine(cross, hides, top, bottom) : first;
    if (el) return { el: el, edge: 'top', at: el.getClientRects()[0].top };

    var at = view.line(), place = null;
    if (before) place = { el: before, edge: 'bottom', at: at };
    if (after) place = { el: after, edge: 'top', at: at, or: place };
    if (comes) place = { el: comes, edge: 'top', at: at, or: place };
    /* `far`: nothing that is in view stays. */
    if (place) place.far = true;
    return place;
  }

  /* Scrolls so that the place is where it should be. Returns the one used. */
  function settle(place) {
    for (; place; place = place.or) {
      var r = place.el.getClientRects()[0];
      if (!r) continue;
      if (place.edge === 'bottom') r = place.el.getBoundingClientRect();
      view.by(r[place.edge] - place.at);
      return place;
    }
    return null;
  }

  /* Where the page was in each mode, for as long as the reader doesn't scroll.
     Going back to a mode returns to the same spot, so switching back and
     forth never drifts. A third mode is worked out from where the reader
     started, not from where the second mode ended up. */
  var trail = null;
  if (DEBUG) api.forget = function () { trail = null; jump.index = -1; };

  function show(next) {
    var root = document.documentElement, from = root.getAttribute(MODE_ATTR);
    /* A card of review comments is placed for the mode it was opened in. */
    closeCard();
    /* The first mode is set while the page is loading, and it must not scroll:
       the browser puts a reloaded page back where it was only if nothing else
       has moved it. */
    if (!from || from === next) {
      root.setAttribute(MODE_ATTR, next);
      return;
    }
    /* The bar's box is as tall as the page was in the mode it was last fitted
       to, and a box that reaches past the end of a page that has just become
       shorter makes the page as long as the box. The page's height and how
       far it scrolls are read here right after a change of mode, so the box
       is fitted again with each change, before the browser would do it. (A
       bar that is held has the window for its box, which doesn't count.) */
    function turnTo(m) {
      root.setAttribute(MODE_ATTR, m);
      if (fitBox) fitBox();
      /* A frame is as tall as its page, which has just changed. */
      if (EMBED) EMBED.fit();
    }
    var y = view.y(), h = view.height();
    if (!trail || trail.h[from] !== h || !(Math.abs(trail.y[from] - y) <= 1)) {
      trail = { start: from, y: {}, h: {} };
      trail.h[from] = h;
    }
    trail.y[from] = y;
    anchor(false);

    var known = trail.y[next] !== undefined;
    if (known) {
      turnTo(next);
      known = view.height() === trail.h[next];
      if (known) view.to(trail.y[next]);
    }
    if (!known) {
      if (root.getAttribute(MODE_ATTR) !== trail.start) {
        turnTo(trail.start);
        view.to(trail.y[trail.start]);
      }
      var place = findPlace(trail.start, next);
      turnTo(next);
      place = settle(place);
      if (DEBUG) api.place = place;
      trail.y[next] = view.y();
      trail.h[next] = view.height();
    }
    anchor(true);
  }

  function setMode(next, remember) {
    /* On a change, and not scrolled away from it since. */
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    mode = next;
    show(next);
    paintModes();
    if (remember) {
      try { sessionStorage.setItem(MODE_KEY, next); } catch (e) { /* nothing to do */ }
    }
    if (tip) tip.hidden = true;
    /* The reader is still on the same change, so the arrows go on from it. */
    if (there) jump.y = view.y();
    else jump.index = -1;
    refreshCount();
    refreshComments();
  }

  function icon(d) {
    return '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="' + d +
      '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* Which of the modes is on. "Side by side" is one of them (see "side by
     side"), and the page keeps its own mode under it. */
  function paintModes() {
    MODES.forEach(function (m) {
      if (modeButtons[m]) modeButtons[m].setAttribute('aria-pressed', m === mode && !side.on ? 'true' : 'false');
    });
    if (sideBtn) sideBtn.setAttribute('aria-pressed', side.on ? 'true' : 'false');
  }

  function button(cls, label, html) {
    var b = make('button', cls);
    b.type = 'button';
    if (html) { b.innerHTML = html; b.setAttribute('aria-label', label); b.title = label; }
    else b.textContent = label;
    return b;
  }

  function buildBar() {
    bar = make('div', 'sdiff-ui sdiff-bar sdiff-bar-quiet');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Changes on this page');

    /* Everything but the page buttons. It is one part of the bar, so that
       the two can go on two rows (see fit()). */
    barMain = make('span', 'sdiff-main');
    countEl = make('span', 'sdiff-count');
    countEl.setAttribute('aria-live', 'polite');
    countEl.textContent = 'Checking for changes…';
    barMain.appendChild(countEl);
    bar.appendChild(barMain);
    /* The box that the bar moves in (see keepOffFooter()). */
    barBox = make('div', 'sdiff-ui sdiff-above-footer');
    barBox.appendChild(bar);
    document.body.appendChild(barBox);
    trackDock();
    keepOffFooter();
    addPages();
  }

  /* The site's footer is as dark as the bar, so the bar is hard to see on it.
     The bar therefore keeps to the bottom of the window only until the footer
     comes into view, and from there on it stays above the footer.

     The browser does the placing. The bar is `position: sticky` at the end
     of a box that covers the page from its top down to the top of the
     footer, so it follows the page smoothly while the page scrolls, and no
     script runs on a scroll. The script only keeps the box as tall as the
     page is above the footer. A page with no footer gets a box the size of
     the window, which leaves the bar at the bottom of the window.

     A bar that follows the footer could move from under the pointer that is
     pressing one of its buttons: a change of mode at the end of a page can
     move the footer, and an arrow pressed there scrolls the footer away. So
     the bar is held where it is from the moment a button on it is pressed,
     and goes to its place when the pointer leaves it. It also goes to its
     place when the reader scrolls the page, pointer still on the bar: a held
     bar would then be left over the footer, or in the middle of the window.
     For the same reason a pointer that only rests on the bar doesn't hold
     it. The arrows themselves never bring the footer into view (see
     scrollToY()). */
  function keepOffFooter() {
    var foot = document.querySelector('body > footer');
    if (!foot || !window.ResizeObserver) {
      barBox.classList.add('sdiff-above-none');
      return;
    }
    /* heldAt is where the page was when the bar was held, or after the last
       press since. */
    var held = false, heldAt = 0, pinned = false;
    function size() {
      if (!held) barBox.style.height = foot.offsetTop + 'px';
    }
    /* The box becomes the window, less `lift` at its bottom, so the bar stays
       where it is in the window whatever the page does. The lift is taken
       from where the bar is now, 16px above the end of its box, so that
       holding it doesn't move it by a fraction of a pixel. */
    function hold() {
      var lift = Math.max(0, window.innerHeight - bar.getBoundingClientRect().bottom - 16);
      held = true;
      heldAt = window.pageYOffset;
      barBox.style.position = 'fixed';
      barBox.style.height = 'auto';
      barBox.style.bottom = lift + 'px';
    }
    function release() {
      if (!held || pinned) return;
      held = false;
      barBox.style.position = barBox.style.bottom = '';
      size();
    }
    size();
    fitBox = size;
    /* "Side by side" covers the page, which can then no longer say where the
       bar goes: the bar stays where it is. When the page is back, the bar is
       held like one that was pressed, and goes to its place as that does. */
    pinBar = function (on) {
      pinned = on;
      if (on && !held) hold();
    };
    /* Whatever makes the page above the footer taller or shorter changes the
       size of body or of one of the elements before the footer. The observer
       is told a moment later, before the next frame. A change of mode fits
       the box itself, at once (see show()). */
    var watch = new ResizeObserver(size);
    watch.observe(document.body);
    for (var el = foot.previousElementSibling; el; el = el.previousElementSibling) watch.observe(el);

    /* A finger isn't on the bar between taps, so only a mouse or a pen holds it. */
    bar.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType !== 'touch' && !held) hold();
    });
    bar.addEventListener('pointerleave', release);
    /* A press scrolls the page itself (an arrow, a change of mode), and that
       is done by the time its click gets here. Any other scroll is the
       reader's. */
    bar.addEventListener('click', function () { heldAt = window.pageYOffset; });
    window.addEventListener('scroll', function () {
      if (held && Math.abs(window.pageYOffset - heldAt) > 1) release();
    }, { passive: true });
  }

  /* The workbench docks a console to the bottom of the window and can grow
     tall. Keep the bar just above it, whatever its height. */
  function trackDock() {
    var dock = null;
    function place() {
      bar.style.setProperty('--sdiff-bottom', (dock ? dock.getBoundingClientRect().height : 0) + 'px');
    }
    function find() {
      dock = document.querySelector('.rwb');
      if (!dock) return false;
      if (window.ResizeObserver) new ResizeObserver(place).observe(dock);
      place();
      return true;
    }
    if (find() || !window.MutationObserver) return;
    var watch = new MutationObserver(function () {
      if (find()) watch.disconnect();
    });
    watch.observe(document.body, { childList: true });
  }

  function liveLink() {
    var a = make('a', 'sdiff-live');
    a.href = OLD_URL;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = 'Live page';
    a.title = 'Open this page on the live site, which is what the changes are compared with';
    a.insertAdjacentHTML('beforeend', icon('M6 3h7v7M13 3 4 12'));
    return a;
  }

  function showMessage(text, withLink) {
    countEl.textContent = text;
    if (withLink) barMain.appendChild(liveLink());
    /* A page with nothing marked can still look different. */
    if (withLink && canSide()) barMain.appendChild(sideButton());
    addCommentsPart();
    fit();
  }

  /* CI tells the page when the branch last took changes from main (see
     layouts/partials/staging-diff.html). If the live page changed after that,
     it has edits the branch doesn't have, and the comparison can't tell them
     from the branch's own. Returns the date of that change, or null. */
  function liveChangeDate(doc) {
    var meta = doc.querySelector('meta[property="article:modified_time"]');
    var live = meta ? Date.parse(meta.getAttribute('content')) : NaN;
    var base = Date.parse(opts.base || '');
    return live > base ? new Date(live) : null;
  }

  function behindWarning(date) {
    var wrap = make('span', 'sdiff-warn');
    var b = button('sdiff-warn-btn', 'Branch is behind main');
    b.setAttribute('aria-expanded', 'false');
    var pop = make('span', 'sdiff-pop');
    pop.setAttribute('role', 'status');
    pop.hidden = true;
    var day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    pop.textContent = 'The live page changed on ' + day + ', after this branch last took changes from main. ' +
      'The branch doesn\u2019t have those changes, so they show up here as if the branch had undone them. ' +
      'To see only what this branch changes, update it from main.';
    b.addEventListener('click', function () {
      pop.hidden = !pop.hidden;
      b.setAttribute('aria-expanded', String(!pop.hidden));
    });
    wrap.appendChild(b);
    wrap.appendChild(pop);
    return wrap;
  }

  /* The label changes with every step. The bar must not change size with it,
     or its buttons would move from under the pointer. So the label shares one
     grid cell with hidden copies of the longest texts it can show, and the
     cell is as wide as the widest of them. There are never more changes than
     marks, and every digit is the same width (tabular figures), so zeros
     stand in for the numbers. With page buttons there is room for two digits
     on every page, so that the arrows are in the same place on each page of
     the branch, unless a page has a hundred marks or more. */
  function reserve(marks) {
    var digits = Math.max(String(marks).length, pagesEl ? 2 : 1);
    if (digits === reserved) return;
    reserved = digits;
    var old = countSlot.querySelectorAll('.sdiff-count-size'), zeros = '0'.repeat(digits), i;
    for (i = 0; i < old.length; i++) old[i].remove();
    function copy(form, text) {
      var el = make('span', 'sdiff-count-size sdiff-count-' + form);
      el.setAttribute('aria-hidden', 'true');
      el.textContent = text;
      countSlot.appendChild(el);
    }
    copy('long', zeros + ' of ' + zeros);
    copy('short', zeros + '/' + zeros);
    fit();
  }

  function showControls() {
    bar.classList.remove('sdiff-bar-quiet');
    countEl.textContent = '';
    countSlot = make('span', 'sdiff-count-slot');
    countLong = make('span', 'sdiff-count-long');
    /* The short form is what a phone shows; a screen reader gets the long one. */
    countShort = make('span', 'sdiff-count-short');
    countShort.setAttribute('aria-hidden', 'true');
    countSlot.appendChild(countLong);
    countSlot.appendChild(countShort);
    countEl.appendChild(countSlot);

    var nav = make('span', 'sdiff-nav');
    var prev = button('sdiff-btn', 'Previous change', icon('M4 10l4-4 4 4'));
    var next = button('sdiff-btn', 'Next change', icon('M4 6l4 4 4-4'));
    /* With all the pages on this one, the arrows go on from one page to the
       next (see allStep()). */
    prev.addEventListener('click', function () { if (side.on) sideStep(-1); else if (all.on) allStep(-1); else step(-1); });
    next.addEventListener('click', function () { if (side.on) sideStep(1); else if (all.on) allStep(1); else step(1); });
    navButtons = [prev, next];
    nav.appendChild(prev);
    nav.appendChild(next);
    barMain.appendChild(nav);

    if (api.behind) {
      barMain.appendChild(behindWarning(api.behind));
      /* A bar with the warning is wider, and gives things up sooner in a
         narrow window (see the style sheet). */
      bar.classList.add('sdiff-bar-behind');
    }

    var key = make('span', 'sdiff-key');
    key.innerHTML = '<span class="sdiff-key-add">Added</span><span class="sdiff-key-del">Removed</span>';
    barMain.appendChild(key);

    var group = make('span', 'sdiff-modes');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'What to show');
    var titles = {
      changes: 'Show what this branch adds and removes',
      before: 'Show the page as it is on the live site',
      after: 'Show the page as this branch builds it'
    };
    MODES.forEach(function (m) {
      var b = button('sdiff-mode', m.charAt(0).toUpperCase() + m.slice(1));
      b.title = titles[m];
      b.addEventListener('click', function () {
        /* Out of "Side by side", on the block that the reader was on. */
        if (side.on) closeSide();
        if (all.on) allMode(m);
        else setMode(m, true);
      });
      modeButtons[m] = b;
      group.appendChild(b);
    });
    /* The fourth mode, when there is a live page to put beside this one. */
    if (canSide()) group.appendChild(sideButton());
    barMain.appendChild(group);

    /* "Hide unchanged" is a switch of its own: it goes with every mode. */
    var folds = make('span', 'sdiff-folds');
    /* Its words, and the icon that stands for them where the bar has no
       room for the words (see fit()). */
    fold.btn = button('sdiff-fold-toggle', 'Hide unchanged', FOLD_ICON + '<span class="sdiff-fold-word">Hide unchanged</span>');
    fold.btn.title = FOLD_TITLE;
    fold.btn.setAttribute('aria-pressed', fold.on ? 'true' : 'false');
    fold.btn.addEventListener('click', function () {
      var on = !fold.on;
      remember(FOLD_KEY, on ? 'on' : 'off');
      if (all.on) allFold(on);
      else if (side.on) sideFold(on);
      else setFold(on, true);
    });
    folds.appendChild(fold.btn);
    barMain.appendChild(folds);
    addCommentsPart();
    fit();
  }

  /* Where a mark is on screen, or null when it is hidden. An inline wrapper
     around a diagram has no size of its own, so its content is measured. */
  function extent(el) {
    var rects = el.getClientRects(), a = Infinity, b = -Infinity, i;
    for (i = 0; i < rects.length; i++) {
      if (rects[i].top < a) a = rects[i].top;
      if (rects[i].bottom > b) b = rects[i].bottom;
    }
    if (rects.length && b - a < 1) {
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        var r = c.getBoundingClientRect();
        if (r.height < 1) continue;
        if (r.top < a) a = r.top;
        if (r.bottom > b) b = r.bottom;
      }
    }
    return rects.length && b - a >= 1 ? { top: a, bottom: b } : null;
  }

  /* Marks that sit close together read as one change, so they count as one
     and the arrows stop there once. Worked out from where the marks are on
     screen, which also keeps hidden tabs out of it. */
  function clusters() {
    var marks = liveRoot.querySelectorAll('.sdiff-m'), items = [], i;
    var top = view.base();
    for (i = 0; i < marks.length; i++) {
      var box = extent(marks[i]);
      if (box) items.push({ el: marks[i], top: box.top + top, bottom: box.bottom + top });
    }
    items.sort(function (x, y) { return x.top - y.top; });
    var out = [], cur = null;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (cur && it.top - cur.bottom <= 32) {
        cur.els.push(it.el);
        if (it.bottom > cur.bottom) cur.bottom = it.bottom;
      } else {
        cur = { top: it.top, bottom: it.bottom, els: [it.el] };
        out.push(cur);
      }
    }
    return out;
  }

  /* The changes on a page are the same whatever the mode, so their count and
     their numbers don't depend on it. The list is made the way "Changes"
     shows the page, because that mode shows every mark. In another mode each
     change is then placed where that mode shows it, and `shows` says whether
     the mode shows anything of it at all. */
  function changes() {
    var list, y = window.pageYOffset, base = view.base();
    var root = document.documentElement;
    /* With the unchanged text folded away, two changes can come close enough
       to count as one. They are told apart on the whole page, so the count
       is what it is without the fold. */
    var folded = root.hasAttribute(FOLD_ATTR) && fold.runs.length > 0;
    if (mode === 'changes' && !folded) {
      list = clusters();
      list.forEach(function (c) { c.shows = true; });
      return list;
    }
    anchor(false);
    root.setAttribute(MODE_ATTR, 'changes');
    if (folded) hideFolds();
    list = clusters();
    root.setAttribute(MODE_ATTR, mode);
    if (folded) showFolds();
    if (window.pageYOffset !== y) window.scrollTo({ top: y, behavior: 'instant' });
    anchor(true);

    list.forEach(function (c) {
      c.top = Infinity;
      c.bottom = -Infinity;
      c.els.forEach(function (el) {
        var box = extent(el);
        if (!box) return;
        c.top = Math.min(c.top, box.top + base);
        c.bottom = Math.max(c.bottom, box.bottom + base);
      });
      c.shows = c.top < Infinity;
    });
    return list;
  }
  if (DEBUG) api.changes = changes;

  /* The change the label names: "1 of 16". It starts on the first one, and
     it stays through a change of mode: the reader is still on that change. */
  var shown = 0;
  /* Whether the mode shows anything of any change. */
  var anyShows = true;

  /* Call it with a number to name that change, and with nothing to keep what
     the label says. */
  function refreshCount(current, list) {
    if (api.state !== 'changed' || (!countSlot && !EMBED)) return;
    list = list || changes();
    var n = list.length;
    if (current !== undefined) shown = current;
    shown = Math.max(0, Math.min(shown, n - 1));
    /* A mode can show nothing of any change: "Before", when a branch only adds. */
    anyShows = side.on || list.some(function (c) { return c.shows; });
    api.count = n;
    /* With all the pages on one, the bar speaks for the page that is being
       read, which may be another one (see paintAll()). */
    if (EMBED) EMBED.changed();
    else if (all.on) paintAll();
    else paintCount((n ? shown + 1 : 0) + ' of ' + n, (n ? shown + 1 : 0) + '/' + n, liveRoot.querySelectorAll('.sdiff-m').length, anyShows);
    return list;
  }

  /* What the bar says about the changes: the label in its long and its short
     form, how many marks to make room for, and whether the arrows have
     anywhere to go. */
  function paintCount(text, short, marks, any) {
    if (!countSlot) return;
    reserve(marks);
    /* Only when it differs, so a screen reader isn't told the same thing twice. */
    if (countLong.textContent !== text) countLong.textContent = text;
    if (countShort.textContent !== short) countShort.textContent = short;
    navButtons.forEach(function (b) {
      b.disabled = !any;
      b.title = any ? b.getAttribute('aria-label') :
        'None of the changes show in “' + mode.charAt(0).toUpperCase() + mode.slice(1) + '”';
    });
  }

  /* Where the arrows put a change: clear of the header, a little way down. */
  function topOffset() {
    return view.lead();
  }

  /* Not smooth: the next press needs to know where the page stopped. And no
     further than the window may go (see ownClamp()). */
  function scrollToY(y) {
    var target = view.clamp(Math.round(y - topOffset()));
    view.to(target);
    return target;
  }

  function flash(els) {
    /* A page opened in a tab that isn't showing: wait until the reader looks. */
    if (document.hidden) {
      document.addEventListener('visibilitychange', function seen() {
        document.removeEventListener('visibilitychange', seen);
        flash(els);
      });
      return;
    }
    var old = liveRoot.querySelectorAll('.sdiff-focus'), i;
    for (i = 0; i < old.length; i++) old[i].classList.remove('sdiff-focus');
    els.forEach(function (el) {
      el.classList.add('sdiff-focus');
      setTimeout(function () { el.classList.remove('sdiff-focus'); }, 1400);
    });
  }

  /* The arrows pass over a change that the mode shows nothing of. At the
     last change they go round to the first, and the other way about. Not
     when `bounded`: with all the pages on one, the arrows go on to the next
     page from there, so this says whether there was a change to go to. */
  function step(dir, bounded) {
    var list = changes(), n = list.length, index = -1, i, k;
    var offset = topOffset(), y = view.y();
    if (jump.index >= 0 && Math.abs(y - jump.y) < 3 && jump.index < n) {
      for (i = 1; i <= n && index < 0; i++) {
        k = jump.index + dir * i;
        if (bounded && (k < 0 || k >= n)) break;
        k = (k % n + n) % n;
        if (list[k].shows) index = k;
      }
    } else if (dir > 0) {
      for (i = 0; i < n && index < 0; i++) if (list[i].shows && list[i].top > y + offset + 4) index = i;
      for (i = 0; !bounded && i < n && index < 0; i++) if (list[i].shows) index = i;
    } else {
      for (i = n - 1; i >= 0 && index < 0; i--) if (list[i].shows && list[i].top < y + offset - 4) index = i;
      for (i = n - 1; !bounded && i >= 0 && index < 0; i--) if (list[i].shows) index = i;
    }
    if (index >= 0) goTo(index, list);
    return index >= 0;
  }

  /* Goes to the first change that the mode shows, or to the last one. */
  function enter(dir) {
    var list = changes(), i;
    for (i = dir > 0 ? 0 : list.length - 1; i >= 0 && i < list.length; i += dir) {
      if (list[i].shows) {
        goTo(i, list);
        return true;
      }
    }
    return false;
  }

  function goTo(index, list) {
    jump.index = index;
    jump.y = scrollToY(list[index].top);
    refreshCount(index, list);
    flash(list[index].els);
  }

  /* ---------------------------------------------------- opening the page --
     A page opens on its first change: the arrows have put the reader there,
     the label says "1 of 16", and the next press goes to the second.

     Not when the page has somewhere else to be.
     - A reloaded page goes back to where it was (see `back`), with the label
       and the arrows as they were. If that is above its first change, it
       goes to that change after all.
     - An address with a # goes to a heading, and a reloaded page whose place
       wasn't kept is put back by the browser. The browser does both once the
       page has loaded, and on this site it scrolls there smoothly, so this
       waits for the page to stop moving. The label then names the change
       the reader is on, or the last one above. */

  function whenStill(fn) {
    var timer = setTimeout(done, 300);
    function moved() {
      clearTimeout(timer);
      timer = setTimeout(done, 150);
    }
    function done() {
      window.removeEventListener('scroll', moved);
      fn();
    }
    window.addEventListener('scroll', moved, { passive: true });
  }

  /* Calls back once the page's height has stayed the same for a while. A
     diagram, for one, is drawn some time after the page has loaded. */
  function whenCalm(fn) {
    var root = document.documentElement, height = root.scrollHeight;
    var start = Date.now(), since = start;
    var timer = setInterval(function () {
      var now = Date.now();
      if (root.scrollHeight !== height) {
        height = root.scrollHeight;
        since = now;
      }
      if (now - since >= 1500 || now - start >= 10000) {
        clearInterval(timer);
        fn();
      }
    }, 250);
  }

  function begin() {
    var place = back && back.mode === mode ? back.y : -1, went = -1;
    /* The browser is about to move the page. */
    var moves = location.hash.length > 1 || (revisit && !back);
    /* What follows is for the page as it opened. A reader who has put all
       the pages on this one in the meantime is where they chose to be. */
    var opened = view;

    function arrive() {
      if (place < 0) { land(); return; }
      /* A folded page may have had room to be this far down (see "room" in
         "hiding what didn't change"). */
      if (!EMBED && document.documentElement.hasAttribute(FOLD_ATTR)) {
        room.allow = 0;
        setRoom(Math.max(room.h, place - roomless()));
      }
      view.to(place);
      went = view.y();
      var list = changes(), line = went + topOffset(), stop = back.stop;
      refreshCount(back.shown, list);
      if (stop >= 0 && stop < list.length && list[stop].shows) {
        jump.index = stop;
        jump.y = went;
        refreshCount(stop, list);
        flash(list[stop].els);
      } else if (!list.some(function (c) { return c.shows && c.top <= line + 4; })) {
        land();
      }
    }
    /* Once more, now that more of the page is there. */
    function again() {
      if (view !== opened) return;
      if (place >= 0 && went < place - 1 && Math.abs(view.y() - went) < 3) {
        /* The page was too short to go all the way. */
        jump.index = -1;
        arrive();
      } else {
        hold();
      }
    }
    function settled() {
      if (moves) {
        if (view === opened) land();
        return;
      }
      again();
      whenCalm(function () {
        again();
        anchor(true);
      });
    }
    if (!moves) {
      /* Until the page is finished, content that arrives above the reader
         must push the text down and leave the scroll position alone: the
         position is the one the finished page had. */
      anchor(false);
      arrive();
    }
    if (document.readyState === 'complete') whenStill(settled);
    else window.addEventListener('load', function () { whenStill(settled); });
  }

  function land() {
    if (jump.index >= 0) return;
    var list = changes(), i;
    if (view.y() > 2 && (locate(list) || location.hash.length > 1)) return;
    for (i = 0; i < list.length; i++) {
      if (list[i].shows) { goTo(i, list); return; }
    }
  }

  /* Names the change the reader is on, or the last one above. Returns false
     when the page is above all of them. */
  function locate(list, quiet) {
    var line = view.y() + topOffset(), k = -1, i;
    for (i = 0; i < list.length; i++) if (list[i].shows && list[i].top <= line + 4) k = i;
    if (k < 0) return false;
    if (list[k].top >= line - 4) {
      /* Right where the arrows leave a change. */
      jump.index = k;
      jump.y = view.y();
      if (!quiet) flash(list[k].els);
    }
    refreshCount(k, list);
    return true;
  }

  /* A new width lays the page out again: marks group into other changes, so
     the count can differ and the numbers move. The label is set again from
     where the page is. On redis.io this also happens a moment after a page
     opens, when the chat widget takes over the page's scrollbar. A new height
     alone changes nothing (a phone's address bar comes and goes). */
  function watchWidth() {
    var width = document.documentElement.clientWidth, timer;
    window.addEventListener('resize', function () {
      var now = document.documentElement.clientWidth;
      if (now === width) return;
      width = now;
      jump.index = -1;
      clearTimeout(timer);
      timer = setTimeout(function () {
        var list = changes();
        if (!locate(list, true)) refreshCount(undefined, list);
      }, 200);
    });
  }

  /* Images that arrive late push the text down. If the reader is still where
     opening the page put them, the change goes back in its place. */
  function hold() {
    if (jump.index < 0 || Math.abs(view.y() - jump.y) >= 3) return;
    var c = changes()[jump.index];
    if (c && c.shows) jump.y = scrollToY(c.top);
  }
  if (DEBUG) api.where = function () { return { index: jump.index, y: jump.y, shown: shown }; };

  /* One shared tooltip: for the notes on changed links and formatting, and
     for the hint that a change leads to its source (see "from a change to
     its source"). */
  function showTip(el, text, at) {
    tip.textContent = text;
    tip.hidden = false;
    placeTip(el, at);
  }

  /* Above the element's first line, or above the point `at` when the
     pointer is somewhere inside a change. */
  function placeTip(el, at) {
    var r = at ? { left: at.x - 12, top: at.y - 10, bottom: at.y + 18 } : el.getClientRects()[0] || el.getBoundingClientRect();
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var left = Math.max(8, Math.min(document.documentElement.clientWidth - w - 8, r.left));
    var topPx = r.top - h - 8;
    /* Under the site's header there is no room. In a frame the header is the
       one of the page around it. */
    if (topPx < (EMBED ? view.top() + 8 : 78)) topPx = r.bottom + 8;
    tip.style.left = left + 'px';
    tip.style.top = topPx + 'px';
  }

  function setUpTip() {
    tip = make('div', 'sdiff-ui sdiff-tip');
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.appendChild(tip);
    liveRoot.addEventListener('mouseover', function (ev) {
      var el = ev.target.closest && !ev.target.closest('.sdiff-ui') && ev.target.closest('[data-sdiff-note]');
      var mark = el && mode === 'changes' && leadsToSource(ev.target);
      if (el && mode === 'changes') showTip(el, el.getAttribute('data-sdiff-note') + (mark ? '\n' + sourceHint(mark) : ''));
    });
    liveRoot.addEventListener('mouseout', function (ev) {
      var el = ev.target.closest && ev.target.closest('[data-sdiff-note]');
      if (el && !(ev.relatedTarget && el.contains(ev.relatedTarget))) tip.hidden = true;
    });
    view.listen(function () { tip.hidden = true; });
  }

  /* ------------------------------------------- from a change to its source --
     A click on a change opens the place on GitHub where the branch made it:
     the line in the "Files changed" of the branch's pull request or, when the
     branch has no pull request yet, in the comparison of the branch with
     main.

     The page has rendered text, and GitHub wants a file and a line. So the
     build lists the lines that the branch changes in the files that pages
     are made from (build/staging_changed_lines.py, published by
     layouts/partials/staging-diff-lines.html), and the script looks for the
     listed line that holds the words of the change: among the added lines
     for what the branch adds, among the removed lines for what it removes.
     Markdown and the page differ in their punctuation and agree in their
     words, so only words are compared (see bestLine()).

     A change that no listed line accounts for (text that comes from a
     layout, or a change that main made on a page where the branch is behind
     main) opens the diff of the page's own file, or the top of the diff
     when the branch doesn't change that file.

     A link, a button or a tab inside a change keeps its own job: a reviewer
     must be able to try a new link. Removed text is not part of the page any
     more, so a link in it leads to the source like the rest of it. */

  var LINES_URL = opts.lines || '';
  var REPO = (opts.repo || '').replace(/\/+$/, '');
  var BRANCH = opts.branch || '';
  var MAIN = opts.main || 'main';
  /* Where GitHub is asked. Another address is for a test, which answers
     from saved replies. */
  var API = (opts.api || 'https://api.github.com').replace(/\/+$/, '');
  var PULL_KEY = 'sdiff-pull';
  var SOURCE_HINT = 'Click to see this change on GitHub';
  var sourceOn = !!(LINES_URL && REPO && BRANCH);
  /* The build's list, once it is here: for each file, its anchor on GitHub
     and its removed (old) and added (new) lines. */
  var sourceFiles = null, linesRequest = null;
  /* The number of the branch's pull request, or 0, and the question that
     finds it (see findPull()). */
  var pull = Number(opts.pr) || 0, pullAsked = null, pullFailed = false;
  /* Where each change was found, and what the page was like then (see
     whereOf()). */
  var places = new WeakMap(), placed = null;
  /* The change that the pointer is on, when a hint is for it, the change
     whose hint is showing, and where the pointer was last seen. */
  var hintTimer = 0, hintMark = null, hintOn = null, hintAt = null;
  /* How long the pointer is on a change before the hint shows, in ms: long
     enough that a pointer on its way across the page sets off no hint at the
     changes it passes, and short enough to feel like at once. */
  var HINT_AFTER = 150;
  /* How long a click waits for a second one, in ms (see setUpSource()). */
  var OPEN_AFTER = 250, openTimer = 0;
  /* How many of a change's first words are looked for, and how far from the
     line that it starts on: so many lines, or so many words. */
  var FIRST_WORDS = 12, RUN = { lines: 8, words: 36 };
  /* The same for the longer look that tells two like blocks apart, and how
     many lines get that look. */
  var LONG_WORDS = 40, LONG_RUN = { lines: 24, words: 120 }, KEPT = 12;
  /* How many lines apart two changed lines with words can be and still be
     one run. Between them are lines that are unchanged or have no words,
     such as the tags that close a block of HTML. */
  var GAP = 8;
  var HTML_TAG = set('a abbr article aside audio b blockquote br button caption center circle code col colgroup dd del details div dl dt em ' +
    'figcaption figure font footer form g h1 h2 h3 h4 h5 h6 header hr i iframe img input ins kbd label li line link main mark meta nav ' +
    'nobr ol option p path picture pre rect s script section select small source span strong style sub summary sup svg table tbody td ' +
    'textarea tfoot th thead tr u ul var video wbr');
  /* Blocks that hold other blocks, as a rule (see sourceOf()). */
  var CONTAINER = set('address article aside details dialog div dl fieldset figure footer form header hgroup main nav ol section table tbody tfoot thead ul');

  function wordsOf(s) {
    return s.toLowerCase().match(RE_WORDS) || [];
  }

  /* A line of Markdown as the page has it: without the addresses of its
     links and without tags, which the page doesn't show. Of a shortcode
     call, only the values that it is given can end up on the page (the
     description of an example, the title of a tab). A placeholder such as
     <cluster-name> is not a tag, and the page shows it. */
  function lineWords(text) {
    return wordsOf(text.replace(/\]\((?:\{\{.*?\}\}|[^)])*\)/g, '] ')
      .replace(/\{\{[<%].*?[%>]\}\}/g, function (call) { return ' ' + (call.match(/"[^"]*"/g) || []).join(' ') + ' '; })
      .replace(/<\/?([A-Za-z][\w-]*)[^>]*>/g, function (tag, name) { return HTML_TAG[name.toLowerCase()] ? ' ' : tag; }));
  }

  function indexSource(data) {
    var out = Object.create(null);
    ((data && data.files) || []).forEach(function (f) {
      var o = { id: f.id, old: [], new: [] };
      function add(list, texts, first, hunk) {
        (texts || []).forEach(function (text, i) {
          var w = lineWords(text);
          if (!w.length) return;
          /* What is weighed against the block: the words of three letters
             and more, when the line has any. The rest is mostly Markdown's
             own (the "a" and "b" that name the boxes of a diagram). */
          var long = w.filter(function (x) { return x.length > 2; });
          list.push({ n: first + i, hunk: hunk, w: w, set: new Set(w), body: new Set(long.length ? long : w) });
        });
      }
      (f.hunks || []).forEach(function (h, i) {
        add(o.old, h.del, h.old, i);
        add(o.new, h.add, h.new, i);
      });
      out[f.path] = o;
    });
    return out;
  }

  /* The text under `node` as one side of the diff has it: `old` leaves out
     what the branch adds and reads the removed words from their marks, `new`
     leaves out what the branch removes. */
  function sideText(node, side, out) {
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { out.push(c.nodeValue); continue; }
      if (c.nodeType !== 1) continue;
      var cl = c.classList;
      if (cl.contains('sdiff-ui')) continue;
      if (side === 'new' ? cl.contains('sdiff-del') || cl.contains('sdiff-ghost') : cl.contains('sdiff-ins') || cl.contains('sdiff-added')) continue;
      if (c.hasAttribute('data-sdiff-t')) { out.push(c.getAttribute('data-sdiff-t')); continue; }
      if (c.localName === 'style' || c.localName === 'script') continue;
      /* The words on a control are a layout's, not the source's: the
         "Language:" list and the buttons at the top of a code example. */
      if (CONTROL[c.localName] || c.localName === 'label') continue;
      if (c.localName === 'img') out.push(c.getAttribute('alt') || '');
      sideText(c, side, out);
    }
    return out;
  }

  /* This page's file, as the list of lines names it: content/…/page.md. The
     list of the branch's pages has it (see "the pages the branch changes").
     A page that the branch doesn't change has none. */
  function ownFile() {
    if (opts.source) return opts.source;
    var at = pages ? placeOf() : -1;
    return at >= 0 ? pages[at].file : '';
  }

  function sideOf(mark) {
    return mark.classList.contains('sdiff-del') || mark.classList.contains('sdiff-ghost') ? 'old' : 'new';
  }

  /* The length of the longest run of words that `a` and `b` share, in order
     and not necessarily next to each other. */
  function inOrder(a, b) {
    var prev = new Array(b.length + 1).fill(0), cur = new Array(b.length + 1).fill(0), i, j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      }
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }

  function bitsOf(n) {
    var c = 0;
    while (n) { n &= n - 1; c++; }
    return c;
  }

  /* Whether the listed line at j goes on from the one before it: in the
     same hunk, or a few unchanged lines further (a removed block comes in
     several hunks when some of its lines are the same as lines of what
     took its place). */
  function goesOn(lines, j) {
    return lines[j].hunk === lines[j - 1].hunk || lines[j].n - lines[j - 1].n <= GAP;
  }

  /* The words of a listed line and of the listed lines that go on from it.
     The source may break a sentence or a block of code over several lines,
     and a change that starts on a line can run on over the next ones. */
  function runWords(lines, i, far) {
    var most = far ? LONG_RUN : RUN, out = lines[i].w, j = i + 1;
    if (j >= lines.length || !goesOn(lines, j)) return out;
    out = out.slice();
    for (; j < lines.length && goesOn(lines, j) && j - i < most.lines && out.length < most.words; j++) {
      Array.prototype.push.apply(out, lines[j].w);
    }
    return out;
  }

  /* The best of `lines` for a change with these first words, in a block with
     these words: the line that the change starts on. Four things are
     weighed. Cover: how many of the first words the line and the lines after
     it have, in their order. Within: how much of the line is in the block,
     which tells apart two lines that got the same word. Lead: how many of
     the first words follow each other from a place on the line itself,
     which tells the line that the change starts on from the one before it.
     Long: the same as cover for more of the change's words (`all`) and
     more lines, which tells apart two blocks of code that start with the
     same lines. A line with none of the first words is not where a change
     starts.

     `after` is the line that the change before this one was found on: of
     two equal lines, the first one from there on wins, because the changes
     on the page come in the order of the lines. */
  function bestLine(first, block, lines, after, all) {
    var n = lines.length, count = first.length, masks = new Array(n), top = [], i, j, k, c;
    var more = all && all.length > count ? all.slice(0, LONG_WORDS) : null;
    for (i = 0; i < n; i++) {
      var m = 0, has = lines[i].set;
      for (j = 0; j < count; j++) if (has.has(first[j])) m |= 1 << j;
      masks[i] = m;
    }
    for (i = 0; i < n; i++) {
      if (count && !masks[i]) continue;
      var L = lines[i], run = masks[i], shared = 0;
      for (j = i + 1; j < n && j - i < RUN.lines && goesOn(lines, j); j++) run |= masks[j];
      L.body.forEach(function (w) { if (block.has(w)) shared++; });
      c = { line: L, at: i, cover: count ? bitsOf(run) / count : 0, within: shared / L.body.size, lead: 0, long: 0 };
      c.score = c.cover * 2 + c.within + (masks[i] & 1 ? 0.05 : 0) + (L.n >= after ? 0.01 : 0);
      /* Keep the best few, the earlier line first among equals. */
      for (k = top.length; k > 0 && top[k - 1].score < c.score; k--);
      if (k < KEPT) {
        top.splice(k, 0, c);
        if (top.length > KEPT) top.pop();
      }
    }
    var best = null;
    for (i = 0; i < top.length; i++) {
      c = top[i];
      if (count) {
        var words = runWords(lines, c.at), own = c.line.w.length;
        c.cover = inOrder(first, words) / count;
        for (j = 0; j < own; j++) {
          for (k = 0; k < count && j + k < words.length && words[j + k] === first[k]; k++);
          if (k / count > c.lead) c.lead = k / count;
        }
        c.long = more ? inOrder(more, runWords(lines, c.at, true)) / more.length : c.cover;
      }
      c.score = c.cover * 2 + c.within + c.lead * 0.1 + c.long * 0.5 + (c.line.n >= after ? 0.01 : 0);
      if (!best || c.score > best.score || (c.score === best.score && c.line.n < best.line.n)) best = c;
    }
    if (DEBUG) bestLine.seen = top;
    return best;
  }

  /* Whether a line accounts for a change. A change of one or two words needs
     the rest of its block to agree with the line, and so does one with no
     words at all (a change of punctuation or of formatting). A line of
     another file than the page's own (`strict`) needs more: two code
     examples can start with the same lines. */
  function accounts(c, count, strict) {
    if (!c) return false;
    if (strict) return count >= 3 ? c.cover >= 0.8 && c.within >= 0.5 && c.long >= 0.5 : count > 0 && c.cover === 1 && c.within >= 0.8;
    if (count >= 3) return c.cover >= 0.6 && (c.within >= 0.3 || c.cover >= 0.9);
    if (count >= 1) return c.cover === 1 && c.within >= 0.5;
    return c.within >= 0.7;
  }

  /* A diagram, or a part that is only flagged as changed, shows more than
     what changed. It has no first words to go by, only its block. */
  function isWhole(mark) {
    return mark.classList.contains('sdiff-changed') || mark.classList.contains('mermaid') || mark.matches(OPAQUE);
  }

  /* The picture that a mark is about, when it is about nothing else: the
     element itself, or the only thing in a mark with no words. */
  function pictureOf(mark) {
    if (mark.localName === 'img') return mark;
    var imgs = mark.querySelectorAll('img');
    return imgs.length === 1 && !RE_WORDCHAR.test(mark.textContent) && !mark.querySelector('[data-sdiff-t]') ? imgs[0] : null;
  }

  /* The changed file that a picture on the page comes from: the site serves
     static/images/… as …/images/…. */
  function pictureFile(img) {
    var at = (img.getAttribute('src') || '').split(/[?#]/)[0].lastIndexOf('/images/');
    if (at < 0) return '';
    var path = 'static' + (img.getAttribute('src') || '').split(/[?#]/)[0].slice(at);
    return sourceFiles[path] ? path : '';
  }

  /* Where the branch made the change that `mark` shows: a file's anchor,
     the side of the diff (L is the old one, R the new) and a line. Without a
     line when no listed line accounts for the change, and null when the
     branch doesn't change the page's file either. */
  function sourceOf(mark, after) {
    if (!sourceFiles) return null;
    if (places.has(mark)) return places.get(mark);
    var side = sideOf(mark), S = side === 'old' ? 'L' : 'R';
    var file = ownFile(), own = sourceFiles[file], place = null, c;

    /* A picture whose file changed has no changed line: the line that names
       it is as it was. */
    var img = pictureOf(mark), drawn = img && pictureFile(img);
    if (drawn) place = { path: drawn, id: sourceFiles[drawn].id, side: '', line: 0 };

    var all = wordsOf(sideText(mark, side, mark.localName === 'img' ? [mark.getAttribute('alt') || ''] : []).join(' '));
    var first = isWhole(mark) ? [] : all.slice(0, FIRST_WORDS);
    var box = mark.closest('td,th') ? mark.closest('tr') : mark.closest(BLOCK_SEL);
    /* A section or a div that holds other blocks says nothing about where
       in the file a change is: every line is in it. The change then stands
       for its own block. */
    if (box && box !== mark && CONTAINER[box.localName] && box.querySelector(BLOCK_SEL)) box = mark;
    var block = new Set(wordsOf(sideText(box || mark, side, []).join(' ')));
    all.forEach(function (w) { block.add(w); });

    if (!place && own) {
      c = bestLine(first, block, own[side], after || 0, all);
      if (accounts(c, first.length, false)) place = { path: file, id: own.id, side: S, line: c.line.n };
    }
    if (!place) {
      /* Text that the page takes from another file: an embed, a code
         example, a data file. The best line of all of them and, of two
         equal ones, the one in the file with fewer changed lines (a file
         that is put together from others has the same lines as they do). */
      var other = null;
      Object.keys(sourceFiles).forEach(function (path) {
        if (path === file) return;
        var lines = sourceFiles[path][side];
        c = bestLine(first, block, lines, 0, all);
        if (!accounts(c, first.length, true)) return;
        if (!other || c.score > other.c.score || (c.score === other.c.score && lines.length < other.size)) other = { c: c, path: path, size: lines.length };
      });
      if (other) place = { path: other.path, id: sourceFiles[other.path].id, side: S, line: other.c.line.n };
    }
    if (!place && own) place = { path: file, id: own.id, side: '', line: 0 };
    places.set(mark, place);
    return place;
  }

  /* Every change's place, in the order of the page, so that each one can go
     by where the one before it was found. */
  function placeAll() {
    var marks = Array.prototype.slice.call(liveRoot.querySelectorAll('.sdiff-m:not(.sdiff-ui)')), after = { L: 0, R: 0 }, i, p;
    for (i = 0; i < marks.length; i++) {
      p = sourceOf(marks[i], after[sideOf(marks[i]) === 'old' ? 'L' : 'R']);
      if (p && p.line) after[p.side] = p.line;
    }
    var file = ownFile(), own = sourceFiles[file];
    if (own && !api.behind) pairOff(marks, file, own);
    /* The old drawing of a changed diagram stands in front of the new one
       (see drawOldDiagram()). It is the same change, so it leads to the
       same place. */
    marks.forEach(function (m) {
      var twin = m.classList.contains('sdiff-ghost') && m.classList.contains('mermaid') && m.nextElementSibling;
      p = twin && twin.classList.contains('mermaid') && places.get(twin);
      if (p && p.line && !(places.get(m) || {}).line) places.set(m, p);
    });
  }

  /* The diagrams and the other parts that are flagged as a whole, when no
     line accounts for them, are paired off in their order with the hunks
     that no change was found in: a diagram with one more arrow may have no
     words in common with the line that draws the arrow, but it is the one
     change left over, and that line is the one hunk left over. A change is
     only paired with a hunk that lies between the hunks of the changes
     around it. A change with words of its own is never paired: if no line
     has its words, the branch didn't write them here.

     Not on a page that is behind main (see placeAll()): many of its changes
     are main's, and no hunk of the branch is theirs. */
  function pairOff(marks, file, own) {
    var p;
    /* The hunk of every listed line, and the first listed line on each side
       of every hunk. */
    var hunkAt = Object.create(null), hunks = [], taken = new Set();
    ['old', 'new'].forEach(function (side) {
      own[side].forEach(function (L) {
        hunkAt[(side === 'old' ? 'L' : 'R') + L.n] = L.hunk;
        var h = hunks[L.hunk] || (hunks[L.hunk] = {});
        if (!h[side]) h[side] = L.n;
      });
    });
    var at = marks.map(function (m) {
      p = places.get(m);
      return p && p.line && p.path === file ? hunkAt[p.side + p.line] : -1;
    });
    at.forEach(function (h) { if (h >= 0) taken.add(h); });
    marks.forEach(function (m, n) {
      p = places.get(m);
      if (!p || p.line || p.path !== file || !isWhole(m)) return;
      var low = -1, high = hunks.length, side = sideOf(m), other = side === 'old' ? 'new' : 'old', found = -1, k;
      for (k = n - 1; k >= 0; k--) if (at[k] >= 0) { low = at[k]; break; }
      for (k = n + 1; k < marks.length; k++) if (at[k] >= 0) { high = at[k]; break; }
      /* The first free hunk in between that has lines on the change's side.
         Failing that, the first free one: a diagram that lost an arrow is
         on the page as it is now, and its hunk has removed lines only. */
      for (k = low + 1; k < high && found < 0; k++) if (hunks[k] && !taken.has(k) && hunks[k][side]) found = k;
      for (k = low + 1; k < high && found < 0; k++) if (hunks[k] && !taken.has(k)) found = k;
      if (found < 0) return;
      taken.add(found);
      at[n] = found;
      var on = hunks[found][side] ? side : other;
      places.set(m, { path: file, id: own.id, side: on === 'old' ? 'L' : 'R', line: hunks[found][on], guess: true });
    });
  }

  /* The place of one change, for a click or for a hint. The places are
     worked out when the first one is asked for, all of them at once (see
     placeAll()), and again when the page isn't what it was: when it has
     finished loading, because a diagram is drawn only then, and when a
     change has come or gone, such as the old drawing of a changed diagram. */
  function whereOf(mark) {
    if (!sourceFiles) return null;
    var count = liveRoot.querySelectorAll('.sdiff-m:not(.sdiff-ui)').length, done = document.readyState === 'complete';
    if (!placed || placed.count !== count || placed.done !== done) {
      var t0 = performance.now();
      places = new WeakMap();
      placeAll();
      placed = { count: count, done: done };
      if (DEBUG) api.sourceTime = performance.now() - t0;
    }
    return sourceOf(mark, 0);
  }

  function sourceUrl(place) {
    var base = pull ? REPO + '/pull/' + pull + '/files' : REPO + '/compare/' + MAIN + '...' + BRANCH;
    return base + (place ? '#diff-' + place.id + (place.line ? place.side + place.line : '') : '');
  }

  /* What a click on `mark` opens, in words: the change's own line, the diff
     of the page's file when no line was found, or the whole diff. */
  function sourceHint(mark) {
    var p = whereOf(mark);
    if (!p) return 'Click to see the branch’s changes on GitHub';
    return p.line || p.path !== ownFile() ? SOURCE_HINT : 'Click to see this page’s changes on GitHub';
  }

  function hasSelection() {
    var picked = window.getSelection && window.getSelection();
    return !!picked && !picked.isCollapsed;
  }

  /* The mark that a click or a pointer on `target` is about, when that leads
     to the source. */
  function leadsToSource(target) {
    if (!sourceOn || mode !== 'changes' || !target.closest || target.closest('.sdiff-ui')) return null;
    var mark = target.closest('.sdiff-m');
    if (!mark || mark.closest('.sdiff-ui')) return null;
    var busy = target.closest('a[href],button,summary,label,input,select,textarea,video,audio,[role="tab"],[role="button"],[onclick],[contenteditable]');
    if (busy && liveRoot.contains(busy) && sideOf(mark) === 'new') return null;
    return mark;
  }

  /* The number of the branch's pull request, asked for once in a tab, or 0.
     GitHub answers anyone for a public repository, some sixty times an hour
     from one address. Without an answer the links go to the comparison with
     main, which shows the same diff. */
  function findPull() {
    if (pullAsked) return pullAsked;
    var repo = /github\.com\/([^/]+)\/([^/]+)$/.exec(REPO);
    if (!pull) {
      try {
        /* "None" is believed for ten minutes: a pull request may be opened
           while the reviewer has the page open. */
        var kept = JSON.parse(sessionStorage.getItem(PULL_KEY));
        if (kept && kept.branch === BRANCH && (kept.pull || Date.now() - kept.at < 600000)) { pull = kept.pull; repo = null; }
      } catch (e) { /* ask */ }
    }
    if (pull || !repo) return (pullAsked = Promise.resolve(pull));
    pullAsked = fetch(API + '/repos/' + repo[1] + '/' + repo[2] + '/pulls?state=open&per_page=1&head=' +
          encodeURIComponent(repo[1] + ':' + BRANCH), { headers: { Accept: 'application/vnd.github+json' } }).then(function (res) {
      return res.ok ? res.json() : Promise.reject(res.status);
    }).then(function (list) {
      pull = (list && list[0] && list[0].number) || 0;
      try { sessionStorage.setItem(PULL_KEY, JSON.stringify({ branch: BRANCH, pull: pull, at: Date.now() })); } catch (e) { /* ask again next time */ }
      return pull;
    }).catch(function () {
      /* The comparison with main, then. */
      pullFailed = true;
      return 0;
    });
    return pullAsked;
  }

  function setUpSource() {
    if (!sourceOn) return;
    document.documentElement.setAttribute('data-sdiff-source', '');
    linesRequest = fetch(LINES_URL, { credentials: 'same-origin' }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (data) {
      sourceFiles = indexSource(data);
    }).catch(function () { /* a click then opens the top of the diff */ });
    findPull();

    /* A click opens the source a moment later, not at once: a double click
       must still select a word, and its first click is a click like any
       other. The second press comes within that moment and calls it off. */
    liveRoot.addEventListener('mousedown', function () {
      clearTimeout(openTimer);
      /* A press is a click or the start of a selection, and the hint is in
         the way of both. */
      noHint();
      if (hintOn && hintOn === hintMark) tip.hidden = true;
    });
    liveRoot.addEventListener('click', function (ev) {
      if (ev.defaultPrevented || ev.button !== 0) return;
      var mark = leadsToSource(ev.target);
      if (!mark) return;
      ev.preventDefault();
      /* The site opens a picture that is clicked, in this tab (a listener on
         the document in static/js/index.js). A changed picture leads to its
         source like any other change, so the click stops here. */
      if (ev.target.localName === 'img') ev.stopPropagation();
      clearTimeout(openTimer);
      /* Text that the reader has just selected, by dragging or with a
         second or third click. */
      if (ev.detail > 1 || hasSelection()) return;
      if (tip) tip.hidden = true;
      var url = sourceUrl(whereOf(mark));
      openTimer = setTimeout(function () {
        if (!hasSelection()) window.open(url, '_blank', 'noopener');
      }, OPEN_AFTER);
    });

    /* A hint, for a pointer that is on a change. It shows every time: a hint
       that stopped after its first few showings read as a fault. A change
       with a note shows the note at once, and the hint with it (see
       setUpTip()).

       It is the pointer that sets off a hint, by coming onto a change or by
       moving on one, and not the page. After a scroll the browser says what
       is under the pointer now, with a mouseover that has the pointer where
       it was. A hint for that would come and go all the way down a page that
       is scrolled with the pointer over its text. */
    function hintSoon() {
      var mark = hintMark;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(function () {
        hintTimer = 0;
        if (mark !== hintMark || !mark.isConnected || mode !== 'changes') return;
        showTip(mark, sourceHint(mark), hintAt);
        hintOn = mark;
      }, HINT_AFTER);
    }
    function noHint() {
      clearTimeout(hintTimer);
      hintTimer = 0;
    }
    function hintShows() {
      return !!hintMark && hintOn === hintMark && !tip.hidden;
    }
    function pointerMoved(ev) {
      var moved = !hintAt || ev.clientX !== hintAt.x || ev.clientY !== hintAt.y;
      hintAt = hintAt || {};
      hintAt.x = ev.clientX;
      hintAt.y = ev.clientY;
      return moved;
    }
    liveRoot.addEventListener('mouseover', function (ev) {
      var moved = pointerMoved(ev), mark = leadsToSource(ev.target);
      if (mark && ev.target.closest('[data-sdiff-note]')) mark = null;
      /* From one part of a change to another: its hint is on its way, or
         it is showing and goes with the pointer. */
      if (mark && mark === hintMark && (hintTimer || hintShows())) {
        if (moved && hintShows()) placeTip(mark, hintAt);
        return;
      }
      noHint();
      /* Onto another change, or onto a link or a button in this one, whose
         click is its own: this hint would say the wrong thing there. */
      if (hintShows() && !ev.target.closest('[data-sdiff-note]')) tip.hidden = true;
      hintMark = mark;
      if (mark && moved) hintSoon();
    });
    liveRoot.addEventListener('mousemove', function (ev) {
      if (!pointerMoved(ev) || !hintMark || ev.buttons) return;
      /* The hint stays with the pointer. In a change of many lines, a hint
         that stayed where it first showed would soon be far from what the
         pointer is on. */
      if (hintShows()) placeTip(hintMark, hintAt);
      /* A scroll or a click took the hint away, the pointer is still on the
         change, and now it moves: the hint comes back. */
      else if (!hintTimer) hintSoon();
    }, { passive: true });
    liveRoot.addEventListener('mouseout', function (ev) {
      var mark = ev.target.closest && ev.target.closest('.sdiff-m');
      if (mark && !(ev.relatedTarget && mark.contains(ev.relatedTarget))) {
        noHint();
        hintMark = hintOn = null;
        if (!ev.target.closest('[data-sdiff-note]')) tip.hidden = true;
      }
    });
    /* A hint that was on its way doesn't show while the page scrolls. */
    view.listen(noHint);
  }
  if (DEBUG) {
    api.source = function (mark) {
      var p = whereOf(mark);
      return p ? { path: p.path, side: p.side, line: p.line, guess: !!p.guess, url: sourceUrl(p) } : { url: sourceUrl(null) };
    };
    /* The lines that were weighed for a mark in its page's own file. */
    api.sourceWhy = function (mark) {
      bestLine.seen = null;
      var own = sourceFiles && sourceFiles[ownFile()];
      if (own) {
        var side = sideOf(mark), all = wordsOf(sideText(mark, side, mark.localName === 'img' ? [mark.getAttribute('alt') || ''] : []).join(' '));
        bestLine(isWhole(mark) ? [] : all.slice(0, FIRST_WORDS), new Set(all), own[side], 0, all);
      }
      return (bestLine.seen || []).map(function (c) {
        return { line: c.line.n, cover: c.cover, within: c.within, lead: c.lead, long: c.long, score: c.score, words: c.line.w.slice(0, 14).join(' ') };
      });
    };
    api.sourceReady = function () { return !!sourceFiles; };
    api.sourceFile = ownFile;
  }

  /* ------------------------------------------------------ review comments --
     The comments that reviewers leave on lines of the branch's pull request
     are shown on the staging page, at the text that the line makes. A
     comment here is a reviewer's comment with its replies, which GitHub
     calls a conversation. Each one has a small numbered marker at the end of
     its paragraph, list item, table row or line of code, and a card shows it
     when the pointer is on the marker or the marker is selected. The bar has
     a part for the comments: their number, and two arrows that go from one
     comment to the next, as the arrows for the changes do. An author then
     sees on the rendered page where the feedback is, and a reviewer sees
     what the others have said.

     GitHub gives the comments of a public repository to anyone (see
     findPull() for how often). Each one names a file, a side of the diff and
     a line, and carries the text of that line. A comment on this page's file
     is placed in one of two ways: at the change that leads to that very line
     (see "from a change to its source"), or else at the block of the page
     that has the line's words. The second way also works on a new page,
     where nothing is marked. A comment on a line that the page doesn't show,
     such as front matter, has no place. It has a number like the others,
     after theirs, and its card opens at the bar.

     GitHub keeps a comment whose line has changed since, but no longer says
     which line it is on. Those are counted and not shown: most of them are
     suggestions that the author has taken.

     Nothing moves when the comments arrive, which is after the page has
     settled. A marker takes no room: it hangs from an empty inline element.
     The bar's part is in the bar from the start, as wide as it will ever be
     (see addCommentsPart()). A comment's text is put on the page as text,
     never as HTML. */

  var CMT_KEY = 'sdiff-comments';
  var CMT_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">' +
    '<path d="M2.5 3h11v8h-6.2L4 13.6V11H2.5z" fill="currentColor"/></svg>';
  /* The comments on this page's file whose line is still in the diff: the
     ones with a place first, in the order of the page, and then the ones
     with none. Each is a first comment with its replies, and `n` is its
     number, from 1. */
  var threads = [];
  /* How many more are on lines that have changed since. */
  var staleThreads = 0;
  /* The places that have comments: { el, threads, set }. `set` holds their
     markers. */
  var stops = [];
  var cmtBlocks = {};
  /* How many comments each file has, for the list of the branch's pages. */
  var cmtByFile = null;
  var card = null, cardAt = null, cardPinned = false, cardTimer = 0, fitTimer = 0;
  /* The bar's part for the comments: the part, its label, the label's text,
     the cell that the text shares with copies of the longest texts it can
     be, and the two arrows. */
  var cmtPart = null, cmtLabel = null, cmtText = null, cmtSlot = null, cmtNav = [];
  /* What the part has to say: 'wait' until GitHub has answered, then 'some'
     (which can be none), or 'off' when GitHub didn't answer. */
  var cmtState = 'wait';
  /* The comment that the label names ("3 of 12"), or -1 before the reader
     has been to one, and where the page was when the arrows went to it. */
  var cmtShown = -1, cmtY = -1;

  /* The comments of a pull request, as GitHub lists them. A tab keeps the
     answer for two minutes: GitHub answers a visitor who isn't signed in
     sixty times an hour from one address, and a reviewer who goes from page
     to page would otherwise ask on every page. Only what the script uses is
     kept. */
  function fetchComments(number) {
    var repo = /github\.com\/([^/]+)\/([^/]+)$/.exec(REPO), all = [];
    if (!repo) return Promise.resolve(all);
    try {
      var kept = JSON.parse(sessionStorage.getItem(CMT_KEY));
      if (kept && kept.pull === number && Date.now() - kept.at < 120000) return Promise.resolve(kept.list);
    } catch (e) { /* ask */ }
    function slim(c) {
      return {
        id: c.id, in_reply_to_id: c.in_reply_to_id || 0, path: c.path, side: c.side, line: c.line || 0, start_line: c.start_line || 0,
        /* The first line of a hunk is its header. The last lines are the ones a comment is on. */
        diff_hunk: [''].concat(String(c.diff_hunk || '').split('\n').slice(1).slice(-14)).join('\n'),
        html_url: c.html_url, body: c.body, created_at: c.created_at, user: { login: c.user && c.user.login }
      };
    }
    function page(k) {
      return fetch(API + '/repos/' + repo[1] + '/' + repo[2] + '/pulls/' + number + '/comments?per_page=100&page=' + k,
        { headers: { Accept: 'application/vnd.github+json' } }).then(function (res) {
        return res.ok ? res.json() : Promise.reject(res.status);
      }).then(function (list) {
        all = all.concat(list.map(slim));
        return list.length === 100 && k < 5 ? page(k + 1) : all;
      });
    }
    return page(1).then(function (list) {
      try { sessionStorage.setItem(CMT_KEY, JSON.stringify({ pull: number, at: Date.now(), list: list })); } catch (e) { /* ask again on the next page */ }
      return list;
    });
  }

  /* GitHub lists every comment on its own. A reply names the comment that it
     answers, and a thread is a first comment with its replies. */
  function threadsOf(list) {
    var byId = Object.create(null), made = Object.create(null), out = [];
    list.forEach(function (c) { byId[c.id] = c; });
    list.forEach(function (c) {
      var first = c, hops = 0;
      while (first.in_reply_to_id && byId[first.in_reply_to_id] && hops++ < 100) first = byId[first.in_reply_to_id];
      var t = made[first.id];
      if (!t) {
        t = made[first.id] = {
          path: first.path || '', side: first.side === 'LEFT' ? 'old' : 'new',
          line: first.line || 0, start: first.start_line || first.line || 0,
          hunk: first.diff_hunk || '', url: first.html_url || '', comments: [], el: null, how: ''
        };
        out.push(t);
      }
      t.comments.push({ who: (c.user && c.user.login) || 'Someone', at: c.created_at || '', body: c.body || '' });
    });
    out.forEach(function (t) {
      t.comments.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    });
    return out;
  }

  /* The text of the last `count` lines of a thread's hunk, on the thread's
     side. GitHub sends the hunk of the diff down to the commented line. */
  function hunkLines(t, count) {
    var rows = t.hunk.split('\n'), out = [], i, sign;
    for (i = rows.length - 1; i > 0 && out.length < count; i--) {
      sign = rows[i].charAt(0);
      if (sign === '\\' || (t.side === 'new' ? sign === '-' : sign === '+')) continue;
      out.unshift(rows[i].slice(1));
    }
    return out;
  }

  /* The text of the lines that a thread is on. */
  function threadLines(t) {
    return hunkLines(t, Math.max(1, t.line - t.start + 1));
  }

  /* The blocks of the page with their words on one side of the diff. A table
     row is one line of the source, so its cells are not looked at one by
     one. A block that only holds other blocks has no words of its own. */
  function pageBlocks(side) {
    if (cmtBlocks[side]) return cmtBlocks[side];
    var out = [], els = liveRoot.querySelectorAll(BLOCK_SEL), i, el, w;
    for (i = 0; i < els.length; i++) {
      el = els[i];
      if (el.localName === 'td' || el.localName === 'th' || el.closest('.sdiff-ui')) continue;
      if (side === 'new' && el.closest('.sdiff-ghost')) continue;
      if (CONTAINER[el.localName] && el.querySelector(BLOCK_SEL)) continue;
      w = wordsOf(sideText(el, side, []).join(' '));
      if (w.length && w.length <= 1500) out.push({ el: el, w: w, set: new Set(w) });
    }
    return (cmtBlocks[side] = out);
  }

  /* How much of `q` the words `w` have, in order. */
  function share(q, w) {
    return inOrder(q, w) / q.length;
  }

  /* The block that has a line's words: the smallest one, and of a list item
     and the paragraph inside it, the paragraph. In a block of code, the line
     of code. Two or three words are too few to go by unless a small block
     has them all. */
  function blockFor(text, side, line) {
    var q = lineWords(text).slice(0, 16), best = null, need = Math.ceil(q.length * 0.6);
    /* What a line of code is known by: the commented line itself, when the
       lines before it were needed to find the block. */
    var own = line === undefined ? q : lineWords(line).slice(0, 16);
    if (q.length < 2) return null;
    pageBlocks(side).forEach(function (b) {
      var had = 0, i, got;
      for (i = 0; i < q.length; i++) if (b.set.has(q[i])) had++;
      if (had < need) return;
      got = share(q, b.w);
      if (!best || got > best.got || (got === best.got && b.w.length <= best.b.w.length)) best = { b: b, got: got };
    });
    if (!best || (q.length >= 4 ? best.got < 0.75 : best.got < 1 || best.b.w.length > 40)) return null;
    var el = best.b.el, rows, top = null, i, got;
    if (el.localName === 'pre' && own.length) {
      rows = el.querySelectorAll('span.line');
      for (i = 0; i < rows.length; i++) {
        got = share(own, wordsOf(sideText(rows[i], side, []).join(' ')));
        if (got >= 0.75 && (!top || got > top.got)) top = { el: rows[i], got: got };
      }
      if (top) el = top.el;
    }
    return el;
  }

  /* The change that leads to a thread's lines, when there is one. */
  function markAt(t) {
    if (!sourceFiles) return null;
    var S = t.side === 'old' ? 'L' : 'R', marks = liveRoot.querySelectorAll('.sdiff-m:not(.sdiff-ui)'), i, p;
    for (i = 0; i < marks.length; i++) {
      p = whereOf(marks[i]);
      if (p && p.path === t.path && p.side === S && p.line >= t.start && p.line <= t.line) return marks[i];
    }
    return null;
  }

  /* The block that a change is in: the row of a cell, and the change itself
     when what it is in only holds other blocks. */
  function blockOf(mark) {
    var box = mark.closest('td,th') ? mark.closest('tr') : mark.closest(BLOCK_SEL);
    return !box || (box !== mark && CONTAINER[box.localName] && box.querySelector(BLOCK_SEL)) ? mark : box;
  }

  function placeThreads(all) {
    var file = ownFile();
    cmtBlocks = {};
    staleThreads = 0;
    threads = all.filter(function (t) {
      if (t.path !== file) return false;
      if (!t.line) staleThreads++;
      return !!t.line;
    });
    threads.forEach(function (t) {
      var mark = markAt(t), rows = threadLines(t), found = null, box, i, around;
      for (i = 0; i < rows.length && !found; i++) found = blockFor(rows[i], t.side);
      /* A line with a word or two on it, such as a line of YAML: the lines
         before it say where it is. The lines that open and close a block
         of code are not on the page. */
      for (i = rows.length + 1; i <= rows.length + 4 && !found; i++) {
        around = hunkLines(t, i).filter(function (row) { return !/^\s*(```|~~~)/.test(row); });
        if (around.length > 1) found = blockFor(around.join(' '), t.side, rows[rows.length - 1]);
      }
      if (mark) {
        /* A change of several lines, such as a new list: the item of it
           that has the line's words. */
        box = blockOf(mark);
        t.el = found && box.contains(found) ? found : box;
        t.how = 'line';
      } else if (found) {
        t.el = found;
        t.how = 'words';
      }
    });
    threads.sort(function (a, b) {
      if (!a.el || !b.el) return a.el ? -1 : b.el ? 1 : a.line - b.line;
      if (a.el === b.el) return a.line - b.line;
      return a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
    stops = [];
    threads.forEach(function (t, i) {
      var last = stops[stops.length - 1];
      t.n = i + 1;
      if (!t.el) return;
      if (last && last.el === t.el) last.threads.push(t);
      else stops.push({ el: t.el, threads: [t], set: null });
    });
  }

  /* The last piece of a block's own text: not the text of a list inside a
     list item, and nothing of the script's own. A block whose text is all
     in the blocks inside it (a list item that holds a paragraph) is asked
     for the first of those. */
  function ownEnd(box) {
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null), n, own = null, any = null, inner = null, near;
    while ((n = walker.nextNode())) {
      if (!/\S/.test(n.nodeValue) || n.parentElement.closest('.sdiff-ui')) continue;
      near = n.parentElement.closest(BLOCK_SEL);
      if (near === box || !box.contains(near)) own = n;
      else if (!inner) inner = near;
      any = n;
    }
    if (own) return own;
    return inner && inner !== box ? ownEnd(inner) || any : any;
  }

  /* Puts a marker's holder at the end of a block's text. A table row has it
     at the end of its last cell. It doesn't go inside a link or a button,
     where a press would be theirs. A drawing has no text to end, and its
     holder goes after it: a picture, and a diagram, whose element Mermaid
     fills with what it draws and reads the diagram's source from. */
  function putAtEnd(el, hold) {
    var box = el.localName === 'tr' ? el.cells[el.cells.length - 1] || el : el;
    var drawing = box.localName === 'img' ? box : box.closest('.mermaid');
    if (drawing) {
      drawing.parentNode.insertBefore(hold, drawing.nextSibling);
      return;
    }
    var last = ownEnd(box), at, busy;
    if (!last) {
      box.appendChild(hold);
      return;
    }
    at = last.nodeValue.search(/\s*$/);
    if (at < last.nodeValue.length) last.splitText(at);
    busy = last.parentElement.closest('a[href],button,summary,label');
    if (busy && box.contains(busy) && busy !== box) busy.parentNode.insertBefore(hold, busy.nextSibling);
    else last.parentNode.insertBefore(hold, last.nextSibling);
  }

  /* A place's markers hang to the right of the end of the text. Where the
     last line is full they would reach out of their block, and out of a
     table or a block of code that scrolls sideways, which would then show a
     scrollbar. Such markers are moved back over the end of the line, and up,
     clear of the words. */
  function fitBadges() {
    stops.forEach(function (s) {
      var b = s.set;
      if (!b) return;
      b.style.left = '';
      b.classList.remove('sdiff-cmt-up');
      if (!b.getClientRects().length) return;
      var box = s.el.closest('pre') || (s.el.localName === 'tr' ? s.el.cells[s.el.cells.length - 1] : s.el.closest(BLOCK_SEL)) || s.el;
      var over = b.getBoundingClientRect().right - (box.getBoundingClientRect().right - 2);
      if (over > 0) {
        b.classList.add('sdiff-cmt-up');
        b.style.left = Math.round(3 - over) + 'px';
      }
    });
  }

  function fitSoon() {
    cancelAnimationFrame(fitTimer);
    fitTimer = requestAnimationFrame(fitBadges);
  }

  function addMarkers() {
    var n = threads.length;
    stops.forEach(function (s) {
      var hold = make('span', 'sdiff-ui sdiff-cmt-at');
      s.set = make('span', 'sdiff-cmt-set');
      s.threads.forEach(function (t) {
        var b = button('sdiff-cmt', 'Comment ' + t.n + ' of ' + n, CMT_ICON);
        b.removeAttribute('title');
        b.setAttribute('data-n', t.n);
        b.setAttribute('aria-expanded', 'false');
        t.badge = b;
        b.addEventListener('mouseenter', function () {
          clearTimeout(cardTimer);
          if (!cardPinned) cardTimer = setTimeout(function () { openCard(t, false); }, 120);
        });
        b.addEventListener('mouseleave', closeSoon);
        b.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          if (card && cardAt === t && cardPinned) {
            closeCard();
            return;
          }
          openCard(t, true);
          /* The reader is on this comment now, and the arrows go on from it. */
          cmtShown = t.n - 1;
          cmtY = view.y();
          refreshComments();
        });
        s.set.appendChild(b);
      });
      hold.appendChild(s.set);
      putAtEnd(s.el, hold);
    });
    fitBadges();
  }

  function closeSoon() {
    clearTimeout(cardTimer);
    if (!cardPinned) cardTimer = setTimeout(closeCard, 280);
  }

  function closeCard() {
    clearTimeout(cardTimer);
    if (!card) return;
    card.remove();
    card = null;
    if (cardAt.el) cardAt.el.classList.remove('sdiff-cmt-on');
    if (cardAt.badge) cardAt.badge.setAttribute('aria-expanded', 'false');
    cardAt = null;
    cardPinned = false;
    if (EMBED) EMBED.fit();
  }

  function dayOf(at) {
    var d = new Date(at);
    return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  /* A comment's text, as text. A suggested change is the one piece of
     Markdown that is told apart, because it is most of what many comments
     are. */
  function bodyOf(text) {
    var out = make('div', 'sdiff-cmt-text'), re = /```([\w-]*)[^\n]*\n([\s\S]*?)\n?```/g, at = 0, m, label, pre;
    function plain(s) {
      s = s.replace(/^\s+|\s+$/g, '');
      if (!s) return;
      var p = make('div', 'sdiff-cmt-plain'), bits = s.split(/`([^`\n]+)`/), i, code;
      /* The odd pieces are what stood between backticks. */
      for (i = 0; i < bits.length; i++) {
        if (i % 2) {
          code = make('code');
          code.textContent = bits[i];
          p.appendChild(code);
        } else if (bits[i]) {
          p.appendChild(document.createTextNode(bits[i]));
        }
      }
      out.appendChild(p);
    }
    while ((m = re.exec(text))) {
      plain(text.slice(at, m.index));
      if (m[1] === 'suggestion') {
        label = make('div', 'sdiff-cmt-label');
        label.textContent = 'Suggested change';
        out.appendChild(label);
      }
      pre = make('pre', 'sdiff-cmt-code');
      pre.textContent = m[2];
      out.appendChild(pre);
      at = re.lastIndex;
    }
    plain(text.slice(at));
    return out;
  }

  /* The card is part of the page and not of the window, so it stays with
     its marker when the page scrolls. The card of a comment that has no
     place on the page belongs to the bar's part for the comments, and stays
     with that. */
  function openCard(t, pinned) {
    clearTimeout(cardTimer);
    if (card && cardAt === t) {
      cardPinned = cardPinned || pinned;
      return;
    }
    closeCard();
    cardAt = t;
    cardPinned = !!pinned;
    card = make('div', 'sdiff-ui sdiff-cmt-card');
    card.setAttribute('role', 'dialog');
    var name = 'Comment ' + t.n + ' of ' + threads.length;
    card.setAttribute('aria-label', name);

    var head = make('div', 'sdiff-cmt-head'), title = make('span', 'sdiff-cmt-title'), b;
    title.textContent = name;
    head.appendChild(title);
    b = button('sdiff-cmt-nav', 'Close', icon('M4 4l8 8M12 4l-8 8'));
    b.addEventListener('click', closeCard);
    head.appendChild(b);
    card.appendChild(head);

    var box = make('div', 'sdiff-cmt-thread'), where, link;
    if (!t.el) {
      where = make('div', 'sdiff-cmt-where');
      where.textContent = 'On a line that this page doesn\u2019t show. Line ' + t.line + ': ' + collapse(threadLines(t).join(' ')).slice(0, 140);
      box.appendChild(where);
    }
    t.comments.forEach(function (c) {
      var one = make('div', 'sdiff-cmt-one'), who = make('div', 'sdiff-cmt-who'), by = make('b'), when = make('span');
      by.textContent = c.who;
      when.textContent = dayOf(c.at);
      who.appendChild(by);
      who.appendChild(when);
      one.appendChild(who);
      one.appendChild(bodyOf(c.body));
      box.appendChild(one);
    });
    if (/^https:\/\/github\.com\//.test(t.url)) {
      link = make('a', 'sdiff-cmt-link');
      link.href = t.url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = 'Reply on GitHub';
      link.insertAdjacentHTML('beforeend', icon('M6 3h7v7M13 3 4 12'));
      box.appendChild(link);
    }
    card.appendChild(box);
    card.addEventListener('mouseenter', function () { clearTimeout(cardTimer); });
    card.addEventListener('mouseleave', closeSoon);

    var r, w, h, left, top, room;
    if (t.badge) {
      document.body.appendChild(card);
      r = t.badge.getBoundingClientRect();
      w = card.offsetWidth;
      h = card.offsetHeight;
      left = Math.max(8, Math.min(document.documentElement.clientWidth - w - 8, r.left - 14));
      /* Under the marker, or over it when the bar or the window's end is in the way. */
      room = view.bottom() - 76 - r.bottom;
      top = h + 8 <= room || r.top - h - 8 < view.top() ? r.bottom + 8 : r.top - h - 8;
      card.style.left = Math.round(left + window.pageXOffset) + 'px';
      card.style.top = Math.round(top + window.pageYOffset) + 'px';
      t.el.classList.add('sdiff-cmt-on');
      t.badge.setAttribute('aria-expanded', 'true');
      /* A card under the last lines of a page in a frame needs the frame to
         be that much taller. */
      if (EMBED) EMBED.fit();
    } else {
      /* Over the bar's part, ending where the part ends, and no further
         left than the window goes. The part is narrower than a card, so the
         card can't take its width from it. In a frame, the bar is the one
         of the page around it. */
      var part = EMBED ? EMBED.part() : cmtPart;
      if (!part) { closeCard(); return; }
      card.classList.add('sdiff-cmt-card-bar');
      card.style.width = Math.min(360, part.ownerDocument.documentElement.clientWidth - 16) + 'px';
      part.appendChild(card);
      r = card.getBoundingClientRect();
      if (r.left < 8) card.style.right = Math.round(r.left - 8) + 'px';
    }
  }

  /* Goes to a comment: opens what hides its place (a collapsed section,
     another tab), brings the place into view, and shows the comment's card.
     A comment that the mode doesn't show is passed over, the way the arrow
     points. */
  function goToComment(i, dir, bounded) {
    var n = threads.length, tries, t = null, up, opens;
    for (tries = 0; tries < n; tries++, i += dir) {
      /* No further than this page's own comments (see stepComment()). */
      if (bounded && (i < 0 || i >= n)) break;
      t = threads[(i % n + n) % n];
      if (!t.el) break;
      for (up = t.el; up && up !== liveRoot; up = up.parentElement) {
        opens = hiderOf(up);
        if (opens) opens.open();
      }
      if (t.badge.getClientRects().length) break;
      t = null;
    }
    if (!t) return false;
    closeCard();
    if (t.el) {
      fitBadges();
      cmtY = scrollToY(t.badge.getBoundingClientRect().top + view.base());
    } else {
      cmtY = view.y();
    }
    openCard(t, true);
    cmtShown = t.n - 1;
    refreshComments();
    return true;
  }

  /* The arrows of the bar's part. From the comment that the reader is on,
     they go to the one after it or before it, and round again at the end.
     From anywhere else they go to the first comment below the place where
     the arrows put things, or to the last one above it, as the arrows for
     the changes do. Not round when `bounded`: with all the pages on one, the
     arrows go on to the next page that has comments, so this says whether
     this page had one more to go to. */
  function stepComment(dir, bounded) {
    var n = threads.length, at = view.line(), to = -1, i, r;
    if (!n) return false;
    var onIt = cmtShown >= 0 && cmtShown < n &&
      ((cardPinned && cardAt === threads[cmtShown]) || Math.abs(view.y() - cmtY) < 3);
    if (onIt) {
      to = cmtShown + dir;
    } else {
      for (i = dir > 0 ? 0 : n - 1; i >= 0 && i < n && to < 0; i += dir) {
        r = threads[i].badge && threads[i].badge.getClientRects()[0];
        if (r && (dir > 0 ? r.top > at + 4 : r.top < at - 4)) to = i;
      }
      /* Below every comment that has a place, the next ones are those with
         none, which come last. */
      for (i = 0; bounded && dir > 0 && i < n && to < 0; i++) if (!threads[i].badge) to = i;
      if (to < 0 && bounded) return false;
      if (to < 0) to = dir > 0 ? 0 : n - 1;
    }
    return goToComment(to, dir, bounded);
  }

  /* The bar's part for the comments: a small copy of the marker, a label,
     and two arrows. It is the last thing in the bar, at its right end, so it
     is in the same place on a page with changes and on a new page: a
     reviewer who looks at the comments on one page after another finds the
     arrows where they were. It goes into the bar when the bar gets its
     controls or its message, which is before GitHub has answered. The bar
     must not grow when the answer comes, so the part is there from the
     start, and its label shares one grid cell with hidden copies of the
     longest texts it can show, as the count of changes does (see reserve()).
     With no comments the part stays, dimmed, for the same reason. */
  function addCommentsPart() {
    if (cmtPart || !REPO || !BRANCH || api.state === 'error') return;
    cmtPart = make('span', 'sdiff-cmts');
    cmtPart.setAttribute('role', 'group');
    cmtPart.setAttribute('aria-label', 'Review comments');
    cmtLabel = make('span', 'sdiff-cmts-label');
    cmtLabel.innerHTML = '<span class="sdiff-cmts-icon">' + CMT_ICON + '</span>';
    cmtSlot = make('span', 'sdiff-cmts-slot');
    cmtText = make('span', 'sdiff-cmts-text');
    cmtText.setAttribute('aria-live', 'polite');
    cmtSlot.appendChild(cmtText);
    reserveComments(2);
    cmtLabel.appendChild(cmtSlot);
    cmtPart.appendChild(cmtLabel);

    var nav = make('span', 'sdiff-nav');
    var prev = button('sdiff-btn', 'Previous comment', icon('M4 10l4-4 4 4'));
    var next = button('sdiff-btn', 'Next comment', icon('M4 6l4 4 4-4'));
    /* With all the pages on this one, the arrows go on to the next page that
       has comments (see allStepComment()). */
    prev.addEventListener('click', function () { if (side.on) sideComment(-1); else if (all.on) allStepComment(-1); else stepComment(-1); });
    next.addEventListener('click', function () { if (side.on) sideComment(1); else if (all.on) allStepComment(1); else stepComment(1); });
    cmtNav = [prev, next];
    nav.appendChild(prev);
    nav.appendChild(next);
    cmtPart.appendChild(nav);
    barMain.appendChild(cmtPart);
    bar.classList.add('sdiff-bar-cmts');
    refreshComments();
  }

  /* The hidden copies of the label's longest texts. Two digits are enough
     for nearly every page. A page with a hundred comments gets more room
     when they arrive, and its bar grows then. */
  function reserveComments(digits) {
    if (cmtSlot.getAttribute('data-digits') === String(digits)) return;
    cmtSlot.setAttribute('data-digits', digits);
    var old = cmtSlot.querySelectorAll('.sdiff-cmts-size'), zeros = '0'.repeat(digits), i;
    for (i = 0; i < old.length; i++) old[i].remove();
    ['Comments\u2026', 'No comments', 'Unavailable', zeros + ' comments', zeros + ' of ' + zeros].forEach(function (text) {
      var el = make('span', 'sdiff-cmts-size');
      el.setAttribute('aria-hidden', 'true');
      el.textContent = text;
      cmtSlot.appendChild(el);
    });
  }

  /* What the bar's part says, and whether its arrows have anywhere to go. */
  function refreshComments() {
    /* With all the pages on one, the bar speaks for the page that is being
       read, which may be another one (see paintAll()). */
    if (EMBED) EMBED.changed();
    else if (all.on) paintAll();
    else if (side.on && side.panes['new'].remote) paintSide();
    else paintComments(commentsNow(), false);
  }

  /* What this page has to say about its comments. */
  function commentsNow() {
    return { state: cmtState, n: threads.length, shown: cmtShown, stale: staleThreads, pull: !!pull };
  }

  /* `c` is what a page says about its comments (see commentsNow()), and
     `far` is whether the arrows have another page to go to. */
  function paintComments(c, far) {
    if (!cmtPart) return;
    var n = c.n, text, say;
    var stale = c.stale ? ' Not shown: ' + c.stale + ' on lines that have changed since.' : '';
    if (c.state === 'wait') {
      text = 'Comments\u2026';
      say = 'Asking GitHub for the review comments';
    } else if (c.state === 'off') {
      text = 'Unavailable';
      say = 'GitHub didn\u2019t answer, so the review comments can\u2019t be shown. ' +
        'It answers 60 requests an hour from one network address.';
    } else if (!n) {
      text = 'No comments';
      say = c.pull ? 'No review comments on the lines of this page.' + stale : 'This branch has no pull request yet';
    } else {
      text = c.shown >= 0 ? (Math.min(c.shown, n - 1) + 1) + ' of ' + n : n === 1 ? '1 comment' : n + ' comments';
      say = (n === 1 ? '1 review comment' : n + ' review comments') + ' on the lines of this page. A reply isn\u2019t counted.' + stale;
    }
    if (n > 99) reserveComments(String(n).length);
    /* Only when it differs, so a screen reader isn't told the same thing twice. */
    if (cmtText.textContent !== text) cmtText.textContent = text;
    cmtLabel.title = say;
    cmtPart.classList.toggle('sdiff-cmts-none', !n);
    /* "Before" is the page without the branch's work, which is what the
       comments are about. */
    var can = (n > 0 || far) && (mode !== 'before' || side.on);
    cmtNav.forEach(function (b) {
      b.disabled = !can;
      b.title = can ? b.getAttribute('aria-label') : n || far ? 'The comments don\u2019t show in \u201cBefore\u201d' : say;
    });
  }

  /* The list of the branch's pages says which of them have comments, so a
     reviewer can go straight to those. */
  function markList() {
    if (!cmtByFile || !listEl || !pages) return;
    var links = listEl.querySelectorAll('.sdiff-list-link'), open = !listEl.hidden;
    pages.forEach(function (p, i) {
      var n = cmtByFile[p.file], a = links[i], tag, tall;
      if (!n || !a || a.querySelector('.sdiff-list-cmt')) return;
      tag = make('span', 'sdiff-list-cmt');
      tag.innerHTML = CMT_ICON;
      tag.appendChild(document.createTextNode(n));
      tag.title = n === 1 ? '1 review comment' : n + ' review comments';
      tall = open ? a.getBoundingClientRect().height : 0;
      a.classList.add('sdiff-list-has-cmt');
      a.insertBefore(tag, a.querySelector('.sdiff-list-path'));
      /* The number takes room from a long title, which can then need one
         more line. In a list that is open, that would move the rows under
         the reader's pointer, so such a number waits until the list is
         opened again. */
      if (open && Math.abs(a.getBoundingClientRect().height - tall) > 0.5) {
        a.removeChild(tag);
        a.classList.remove('sdiff-list-has-cmt');
      }
    });
  }

  function setUpComments() {
    if (!REPO || !BRANCH) {
      api.commentsDone = true;
      return;
    }
    Promise.all([pagesRequest, linesRequest]).then(findPull).then(function (number) {
      if (!number && pullFailed) throw new Error('no answer about the pull request');
      return number ? fetchComments(number) : [];
    }).then(function (list) {
      var all = threadsOf(list);
      cmtByFile = Object.create(null);
      all.forEach(function (t) {
        if (t.line) cmtByFile[t.path] = (cmtByFile[t.path] || 0) + 1;
      });
      markList();
      placeThreads(all);
      addMarkers();
      /* A block with a comment stays on the page (see "hiding what didn't
         change"). */
      if (fold.laid && stops.length) layFolds();
      cmtState = 'some';
      if (!threads.length) return;
      document.addEventListener('click', function (ev) {
        if (card && cardPinned && !(ev.target.closest && ev.target.closest('.sdiff-cmt-card,.sdiff-cmt,.sdiff-cmts'))) closeCard();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') closeCard();
      });
      var wide = document.documentElement.clientWidth;
      window.addEventListener('resize', function () {
        /* A frame is made taller for a card that hangs below its page (see
           setHeight()), which is a resize too, and not one that moves the
           card's marker. */
        if (EMBED && document.documentElement.clientWidth === wide) return;
        wide = document.documentElement.clientWidth;
        closeCard();
        fitSoon();
      });
      /* Text that wraps another way (a change of mode, a tab, a font that
         arrives) can make a last line full, or free one. */
      if (window.ResizeObserver) new ResizeObserver(fitSoon).observe(liveRoot);
    }).catch(function (err) {
      /* The page is then as it is without comments, and the bar says so. */
      cmtState = 'off';
      if (DEBUG && window.console) console.warn('[staging-diff] comments', err);
    }).then(function () {
      refreshComments();
      api.commentsDone = true;
    });
  }
  if (DEBUG) {
    api.comments = function () {
      return {
        pull: pull, stale: staleThreads, stops: stops.length, state: cmtState, shown: cmtShown,
        threads: threads.map(function (t) {
          return {
            number: t.n, path: t.path, side: t.side, line: t.line, start: t.start, how: t.how, n: t.comments.length,
            text: collapse(threadLines(t).join(' / ')).slice(0, 200),
            at: t.el ? collapse(sideText(t.el, t.side, []).join(' ')).slice(0, 4000) : null, tag: t.el ? t.el.localName : null
          };
        })
      };
    };
  }

  /* ----------------------------------------------- changes you can't see */

  /* Says what `el` is when it can hide its content: one tab of a set, or a
     collapsed section. Returns how to name it and how to open it. */
  function hiderOf(el) {
    var box, i, label;
    if (el.localName === 'details') {
      if (el.open) return null;
      return { box: el, key: 'details', kind: 'details', order: 0, panel: el, open: function () { el.open = true; } };
    }
    if (el.classList.contains('panel') && el.hasAttribute('data-lang') &&
        el.parentElement && el.parentElement.classList.contains('codetabs')) {
      box = el.parentElement;
      var select = box.querySelector('select.lang-selector'), lang = el.getAttribute('data-lang');
      label = lang;
      for (i = 0; select && i < select.options.length; i++) {
        if (select.options[i].value === lang) label = collapse(select.options[i].textContent);
      }
      return {
        box: box, key: lang, kind: 'tabs', label: label, panel: el,
        order: Array.prototype.indexOf.call(box.children, el),
        open: function () {
          if (!select || select.value === lang) return;
          select.value = lang;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      };
    }
    if (el.classList.contains('tab-content') && (box = el.closest('.generic-tabs'))) {
      var index = Number(el.getAttribute('data-tab-index')) || 0;
      var labels = box.querySelectorAll('.tab-label'), chooser = box.querySelector('.content-selector');
      if (labels[index]) label = collapse(labels[index].textContent);
      else if (chooser && chooser.options[index]) label = collapse(chooser.options[index].textContent);
      else label = 'Tab ' + (index + 1);
      return {
        box: box, key: String(index), kind: 'tabs', label: label, panel: el, order: index,
        open: function () {
          var radio = box.querySelectorAll('.tab-radio')[index];
          if (box.genericTabs) box.genericTabs.switchToTab(index);
          else if (radio) radio.click();
        }
      };
    }
    return null;
  }

  /* A change in a tab that isn't showing, or in a collapsed section, would go
     unseen. Each set of tabs and each collapsed section that holds a change
     gets a short note above it that says so and opens the right place. */
  function addNotes() {
    var old = liveRoot.querySelectorAll('.sdiff-note:not(.sdiff-flag)'), i;
    for (i = 0; i < old.length; i++) old[i].remove();

    var found = new Map(), marks = liveRoot.querySelectorAll('.sdiff-m');
    for (i = 0; i < marks.length; i++) {
      for (var p = marks[i].parentElement; p && p !== liveRoot; p = p.parentElement) {
        var h = hiderOf(p);
        if (!h) continue;
        var places = found.get(h.box);
        if (!places) found.set(h.box, (places = new Map()));
        if (!places.has(h.key)) places.set(h.key, h);
      }
    }

    found.forEach(function (places, box) {
      var list = Array.from(places.values()).sort(function (a, b) { return a.order - b.order; });
      var note = make('div', 'sdiff-ui sdiff-note sdiff-m');
      note.setAttribute('role', 'note');
      var text = make('span');
      text.textContent = list[0].kind === 'details' ? 'Changes inside this collapsed section' : 'Tabs with changes:';
      note.appendChild(text);
      list.forEach(function (h) {
        var b = button('sdiff-note-btn', h.kind === 'details' ? 'Show' : h.label);
        b.addEventListener('click', function () {
          h.open();
          if (SIDE && EMBED.picked) EMBED.picked(h.box, h.key);
          var first = h.panel.querySelector('.sdiff-m');
          var at = first && extent(first);
          if (!at) return;
          /* The label names the change that this mark is part of, and the
             arrows go on from it. */
          var all = changes(), k = -1;
          all.forEach(function (c, i) { if (c.els.indexOf(first) >= 0) k = i; });
          jump.index = k;
          jump.y = scrollToY(at.top + view.base());
          flash([first]);
          refreshCount(k < 0 ? undefined : k, all);
        });
        note.appendChild(b);
      });
      box.parentNode.insertBefore(note, box);
    });
  }

  /* A dot in "On this page" next to each section that has a change. */
  function markToc() {
    var toc = document.getElementById('TableOfContents');
    if (!toc) return;
    var nodes = liveRoot.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id],.sdiff-m'), link = null;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (HEADING[n.localName] && n.id) {
        var a = toc.querySelector('a[href="#' + n.id.replace(/["\\]/g, '\\$&') + '"]');
        if (a) link = a;
      }
      if (link && n.classList.contains('sdiff-m')) link.classList.add('sdiff-toc');
    }
  }

  /* ------------------------------------------------------ changed images */

  var IMAGE_LIMIT = 40;

  /* Enough of a file's headers to tell whether two files are the same,
     without downloading them. The bucket sends an MD5 for every object. */
  function fingerprint(url) {
    return fetch(url, { method: 'HEAD', credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) return null;
      return { hash: res.headers.get('x-goog-hash'), size: res.headers.get('content-length') };
    }).catch(function () { return null; });
  }

  function sameFile(a, b) {
    if (!a || !b) return true;
    if (a.hash && b.hash) return a.hash === b.hash;
    if (a.size && b.size) return a.size === b.size;
    return true;
  }

  function markImage(img, oldUrl) {
    if (!img.isConnected || img.closest('.sdiff-m')) return 0;
    var copy = scrub(img.cloneNode(false));
    copy.setAttribute('src', oldUrl);
    copy.removeAttribute('srcset');
    copy.classList.add('sdiff-atom');
    var del = make('del', 'sdiff-del sdiff-m');
    del.appendChild(copy);
    img.parentNode.insertBefore(del, img);
    img.classList.add('sdiff-ins', 'sdiff-m');
    return 1;
  }

  /* A pull request can replace an image and keep its file name. The page's
     HTML is then the same on both sides, so each image that the comparison
     left alone is checked against the live copy of the same file. Resolves
     to the number of images that changed. */
  function checkImages() {
    var byPath = new Map(), imgs = liveRoot.querySelectorAll('img[src]'), i;
    for (i = 0; i < imgs.length; i++) {
      var img = imgs[i], url;
      if (img.closest('.sdiff-m')) continue;
      try { url = new URL(img.getAttribute('src'), location.href); } catch (e) { continue; }
      if (url.origin !== location.origin || url.pathname.indexOf(NEW_ROOT) !== 0) continue;
      var list = byPath.get(url.pathname);
      if (!list) {
        if (byPath.size >= IMAGE_LIMIT) continue;
        byPath.set(url.pathname, (list = []));
      }
      list.push(img);
    }

    var jobs = [], total = 0;
    byPath.forEach(function (list, path) {
      var oldUrl = OLD_ROOT + path.slice(NEW_ROOT.length);
      jobs.push(function () {
        return Promise.all([fingerprint(path), fingerprint(oldUrl)]).then(function (r) {
          if (sameFile(r[0], r[1])) return;
          list.forEach(function (img) { total += markImage(img, oldUrl); });
        });
      });
    });
    function worker() {
      var job = jobs.shift();
      return job ? job().then(worker) : Promise.resolve();
    }
    return Promise.all([worker(), worker(), worker(), worker()]).then(function () { return total; });
  }

  /* ------------------------------------------- hiding what didn't change --
     "Hide unchanged" in the bar folds the page down to its changes. Each
     stretch of the page that the branch leaves alone goes, and a thin strip
     in its place says what is behind it. A press on the strip brings that
     stretch back.

     What stays: every change, the block before it and the block after it,
     the heading of its section, the page's title, and every block that has a
     review comment. A long table or list with a change in it is folded the
     same way, row by row or item by item.

     The strips are the script's own elements, and the page's elements only
     get a class, so the page's text is what it was. Which stretches go
     doesn't depend on the mode: text without a change is the same in
     "Before" and in "After". The changes are still counted the way the
     whole page shows them (see changes()), so the count and the numbers in
     the bar are the same with the switch on and off. */

  /* What keeps a block on the page: a change, or a review comment. */
  var HOT = '.sdiff-m,.sdiff-cmt-at';
  /* What is folded inside when it is long and has a change: a table by its
     rows, a list by its items, and a part that opens and closes (the
     arguments of a command are one `<details>`) by its blocks. */
  var FOLD_INSIDE = 'table,ul,ol,details';
  /* How many blocks stay on each side of a change. */
  var FOLD_NEAR = 1;
  /* A stretch shorter than this stays: a strip in its place would save
     nothing. And a table or a list is folded inside from this height on. */
  var FOLD_MIN = 120, FOLD_DEEP = 400;
  var FOLD_ICON = icon('M4.5 6L8 2.5 11.5 6M4.5 10L8 13.5 11.5 10');

  function hasHot(el) {
    return el.matches(HOT) || !!el.querySelector(HOT);
  }

  function notStrip(el) {
    return !el.classList.contains('sdiff-fold');
  }

  /* A heading's words, without the link that repeats its id. */
  function headingText(h) {
    var copy = h.cloneNode(true), extra = copy.querySelectorAll('a.header-link,.sdiff-ui'), i;
    for (i = 0; i < extra.length; i++) extra[i].remove();
    return collapse(copy.textContent);
  }

  /* What a strip says: how many rows or items it stands for, or the
     sections that are behind it. */
  function foldLabel(kind, els, count) {
    if (kind === 'row') return count + (count === 1 ? ' unchanged row' : ' unchanged rows');
    if (kind === 'item') return count + (count === 1 ? ' unchanged item' : ' unchanged items');
    var heads = [], text = 'Unchanged text';
    els.forEach(function (el) {
      var name = el.localName === 'details' ? el.firstElementChild : null;
      var words = HEADING[el.localName] ? headingText(el) : name && name.localName === 'summary' ? headingText(name) : '';
      if (words) heads.push(words);
    });
    if (heads.length) text += ' · ' + heads.slice(0, 2).join(' · ');
    if (heads.length > 2) text += ' · ' + (heads.length - 2) + (heads.length === 3 ? ' more section' : ' more sections');
    return text;
  }

  function makeStrip(run, cols) {
    var kind = run.kind;
    var strip = make(kind === 'row' ? 'tr' : kind === 'item' ? 'li' : 'div', 'sdiff-ui sdiff-fold sdiff-fold-' + kind);
    var b = make('button', 'sdiff-fold-btn'), text = make('span', 'sdiff-fold-text'), show = make('span', 'sdiff-fold-show'), cell;
    b.type = 'button';
    b.innerHTML = FOLD_ICON;
    b.title = 'Show this part of the page';
    text.textContent = run.label;
    show.textContent = 'Show';
    b.appendChild(text);
    b.appendChild(show);
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      openRun(run, true);
    });
    if (kind === 'row') {
      cell = make('td');
      cell.colSpan = cols;
      cell.appendChild(b);
      strip.appendChild(cell);
    } else {
      strip.appendChild(b);
    }
    return strip;
  }

  /* Folds a stretch away: `els` are blocks that follow one another in
     `parent`, and `count` is how many of them take room on the page. */
  function addRun(parent, els, kind, count) {
    var run = { els: els, kind: kind, strip: null, label: foldLabel(kind, els, count) }, cols = 0, i;
    if (kind === 'row') {
      for (i = 0; els[0].cells && i < els[0].cells.length; i++) cols += els[0].cells[i].colSpan || 1;
    }
    run.strip = makeStrip(run, cols || 1);
    /* Items that don't show aren't numbered, so the strip counts for them
       and the items after it keep their numbers. */
    if (kind === 'item' && parent.localName === 'ol') run.strip.style.counterIncrement = 'list-item ' + count;
    /* The strip goes into the page when the switch is turned on (see
       showFolds()). */
    els.forEach(function (el) {
      el.classList.add('sdiff-folded');
      fold.byEl.set(el, run);
    });
    fold.runs.push(run);
  }

  /* Folds one level of the page: `kids` are its blocks, in order. Returns
     the ones that hold a change, which may be folded inside. */
  function foldLevel(parent, kids, kind) {
    var n = kids.length, hot = [], keep = [], size = [], start = -1, i, j, left;
    for (i = 0; i < n; i++) {
      size[i] = kids[i].getBoundingClientRect();
      hot[i] = hasHot(kids[i]);
      keep[i] = hot[i] || fold.open.has(kids[i]) || (kind === 'block' && (kids[i].localName === 'h1' || kids[i].localName === 'summary')) ||
        (!!fold.target && kids[i].contains(fold.target));
    }
    for (i = 0; i < n; i++) {
      if (!hot[i]) continue;
      /* The blocks next to the change, not counting what takes no room. */
      for (j = i - 1, left = FOLD_NEAR; j >= 0 && left > 0; j--) {
        keep[j] = true;
        if (size[j].height >= 1) left--;
      }
      for (j = i + 1, left = FOLD_NEAR; j < n && left > 0; j++) {
        keep[j] = true;
        if (size[j].height >= 1) left--;
      }
      /* The heading of the change's section. */
      for (j = i - 1; j >= 0; j--) {
        if (HEADING[kids[j].localName]) {
          keep[j] = true;
          break;
        }
      }
    }
    /* kids[start] to kids[end - 1] is a stretch with nothing to keep. */
    function close(end) {
      var first = -1, last = -1, count = 0, k;
      for (k = start; k < end; k++) {
        if (size[k].height < 1) continue;
        if (first < 0) first = k;
        last = k;
        count++;
      }
      if (first < 0 || size[last].bottom - size[first].top < FOLD_MIN) return;
      addRun(parent, kids.slice(start, end), kind, count);
    }
    for (i = 0; i <= n; i++) {
      if (i < n && !keep[i]) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        close(i);
        start = -1;
      }
    }
    return kids.filter(function (k, at) { return hot[at]; });
  }

  /* A cell that spans rows ties its rows together, so such a table stays
     whole. */
  function spansRows(table) {
    var cells = table.querySelectorAll('[rowspan]'), i;
    for (i = 0; i < cells.length; i++) if (cells[i].rowSpan > 1) return true;
    return false;
  }

  /* The long tables and lists in a block that has a change: their rows and
     items are folded like the page's blocks, and so on inside those. A
     table or a list that is new or removed as a whole is all change. */
  function foldInside(kid) {
    var boxes = kid.matches(FOLD_INSIDE) ? [kid] : Array.prototype.filter.call(kid.querySelectorAll(FOLD_INSIDE), function (b) {
      var up = b.parentElement.closest(FOLD_INSIDE);
      return !up || !kid.contains(up);
    });
    boxes.forEach(function (box) {
      var hots = [];
      if (box.closest('.sdiff-added,.sdiff-ghost') || !box.querySelector(HOT)) return;
      if (box.getBoundingClientRect().height < FOLD_DEEP) return;
      if (box.localName === 'table') {
        if (spansRows(box)) return;
        Array.prototype.forEach.call(box.tBodies, function (body) {
          hots = hots.concat(foldLevel(body, Array.prototype.filter.call(body.children, notStrip), 'row'));
        });
      } else {
        hots = foldLevel(box, Array.prototype.filter.call(box.children, notStrip), box.localName === 'details' ? 'block' : 'item');
      }
      hots.forEach(foldInside);
    });
  }

  /* Shows the page folded. The strips are in the page only while it is: an
     element between two blocks, even one that doesn't show, changes which of
     the page's own style rules apply to them (`h2 + p`, `:first-child`), so
     a page with the switch off would not be quite the page it was.
     A row is folded with `visibility: collapse`, which keeps the widths of
     the table's columns (see the styles). A browser that leaves a gap for
     such a row hides it like the rest. */
  function showFolds() {
    var root = document.documentElement, row;
    fold.runs.forEach(function (run) {
      if (!run.strip.isConnected) run.els[0].parentNode.insertBefore(run.strip, run.els[0]);
    });
    root.setAttribute(FOLD_ATTR, fold.plain ? 'plain' : 'on');
    if (fold.plain !== null) return;
    row = liveRoot.querySelector('tr.sdiff-folded');
    if (!row || row.closest('table').getBoundingClientRect().height < 1) return;
    fold.plain = row.getBoundingClientRect().height >= 1;
    if (fold.plain) root.setAttribute(FOLD_ATTR, 'plain');
  }

  /* Shows the whole page again. */
  function hideFolds() {
    document.documentElement.removeAttribute(FOLD_ATTR);
    fold.runs.forEach(function (run) { run.strip.remove(); });
  }

  function clearFolds() {
    fold.runs.forEach(function (run) {
      run.els.forEach(function (el) { el.classList.remove('sdiff-folded'); });
      run.strip.remove();
    });
    fold.runs = [];
    fold.byEl = new WeakMap();
  }

  /* The first block that starts in view, or else the innermost one that is
     across the top of the window, and how high it is in the real window. */
  function seen() {
    var top = view.top(), bottom = view.bottom(), els = liveRoot.querySelectorAll(BLOCK_SEL), found = null, i, r;
    var folded = document.documentElement.hasAttribute(FOLD_ATTR);
    for (i = 0; i < els.length; i++) {
      r = els[i].getClientRects()[0];
      if (!r || r.bottom - r.top < 1 || r.bottom <= top + SLIVER) continue;
      if (r.top >= bottom) break;
      /* What is in a row that is folded away has a box, and doesn't show. */
      if (els[i].closest('.sdiff-ui') || (folded && els[i].closest('.sdiff-folded'))) continue;
      found = { el: els[i], at: r.top + view.off() };
      if (r.top >= top) break;
    }
    return found;
  }

  function keepAt(place) {
    var r = place && place.el.isConnected ? place.el.getClientRects()[0] : null;
    if (r) view.by(r.top + view.off() - place.at);
  }

  /* Works out which stretches fold away. It is done on the whole page, with
     nothing folded, and again when the page gets a change or a comment that
     it didn't have: a picture that turns out to be new, the comments that
     GitHub sends. What the reader is looking at stays where it is. */
  function layFolds() {
    if (api.state !== 'changed') return;
    var root = document.documentElement, shows = root.hasAttribute(FOLD_ATTR), place = null;
    if (shows) {
      anchor(false);
      place = seen();
    }
    clearFolds();
    root.removeAttribute(FOLD_ATTR);
    /* A heading that the address names stays. */
    fold.target = null;
    if (!EMBED && location.hash.length > 1) {
      try { fold.target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { fold.target = null; }
      if (fold.target && !liveRoot.contains(fold.target)) fold.target = null;
    }
    /* A page in a frame that isn't showing has no layout to go by (see
       setFold()). */
    fold.blind = liveRoot.getBoundingClientRect().height < 1;
    if (!fold.blind) {
      foldLevel(liveRoot, Array.prototype.filter.call(liveRoot.children, notStrip), 'block').forEach(foldInside);
    }
    fold.laid = true;
    fold.trail = null;
    if (fold.on) showFolds();
    if (shows || fold.on) {
      if (fitBox) fitBox();
      if (EMBED) EMBED.fit();
    }
    if (shows) {
      keepAt(place);
      anchor(true);
      lessRoom();
    }
    /* The other frame of "Side by side" folds the same blocks (see
       matchFolds()). */
    if (SIDE && !fold.told) EMBED.folds();
  }

  /* Brings a stretch back. With `still`, nothing above the strip moves: the
     block before it is held where it is. (The stretch's first block can be
     a pixel or two from where the strip was, where the two keep another
     distance from that block.) A strip with nothing before it gives its
     place to the stretch's first block. */
  function openRun(run, still) {
    if (!run.strip.isConnected) return;
    var was = 0, hold = null, i;
    closeCard();
    if (tip) tip.hidden = true;
    if (still) {
      anchor(false);
      for (hold = run.strip.previousElementSibling; hold && hold.getBoundingClientRect().height < 1; hold = hold.previousElementSibling) { /* doesn't show */ }
      was = (hold || run.strip).getBoundingClientRect().top + view.off();
    }
    run.els.forEach(function (el) {
      el.classList.remove('sdiff-folded');
      fold.open.add(el);
      fold.byEl.delete(el);
    });
    fold.touched = true;
    run.strip.remove();
    fold.runs.splice(fold.runs.indexOf(run), 1);
    if (fitBox) fitBox();
    if (EMBED) EMBED.fit();
    if (still) {
      for (i = 0; i < run.els.length && !hold; i++) if (run.els[i].getClientRects().length) hold = run.els[i];
      if (hold) view.by(hold.getBoundingClientRect().top + view.off() - was);
      anchor(true);
    }
    trail = null;
    fold.trail = null;
    /* A longer page needs less room. */
    lessRoom();
    /* The other frame of "Side by side" brings the same stretch back (see
       sameOpen()). */
    if (SIDE && !fold.told) EMBED.opened(run.els);
  }

  /* Brings back the stretch that `el` is in, when it is folded away: a
     heading that a link of the page goes to. */
  function reveal(el) {
    var did = false, p, run;
    /* With the switch off, nothing is folded away. */
    if (!document.documentElement.hasAttribute(FOLD_ATTR)) return false;
    for (p = el; p && p !== liveRoot; p = p.parentElement) {
      run = fold.byEl.get(p);
      if (run) {
        openRun(run, false);
        did = true;
      }
    }
    return did;
  }

  /* A folded page can be so short that the window can't stay where it is:
     the reader's paragraph would jump, the footer would come into view, and
     the bar would leave the bottom of the window to stay above it. So the
     page gets room after its last page, before the footer: as much empty
     space as it takes to leave the window where it is, with no more of the
     footer in view than there was. The room goes again as the reader
     scrolls up, and when the switch is turned off. Only the page that owns
     the window has it: not a page in a frame, unless the frame scrolls
     itself, as the two of "Side by side" do. */
  var room = { el: null, h: 0, allow: 0 };
  var OWN = !EMBED || !!SIDE;

  /* How far the window can go before the footer shows, without the room. */
  function roomless() {
    var foot = document.querySelector('body > footer');
    var end = foot ? foot.getBoundingClientRect().top + window.pageYOffset : document.documentElement.scrollHeight;
    return end - room.h - window.innerHeight;
  }

  function setRoom(h) {
    h = Math.max(0, Math.ceil(h));
    if (h === room.h) return;
    if (!room.el) {
      var foot = document.querySelector('body > footer');
      room.el = make('div', 'sdiff-ui sdiff-room');
      room.el.setAttribute('aria-hidden', 'true');
      if (foot) document.body.insertBefore(room.el, foot);
      else document.body.appendChild(room.el);
      window.addEventListener('scroll', trimRoom, { passive: true });
    }
    room.h = h;
    room.el.style.height = h + 'px';
    if (fitBox) fitBox();
  }

  /* Before the page changes: how much of the footer shows now, and plenty
     of room for a page that is about to get shorter. */
  function roomBefore(shorter) {
    if (!OWN) return;
    room.allow = Math.max(0, window.pageYOffset - roomless());
    if (shorter) setRoom(room.h + document.documentElement.scrollHeight);
  }

  /* No more room than the window needs where it is. A page that is shorter
     than the window has to be longer than its footer says, to go this far
     down: a frame of "Side by side" is tall for its page. (The page's own
     length is its length now less the room, while it has room to scroll.) */
  function trimRoom() {
    if (!room.h) return;
    var y = window.pageYOffset, tall = document.documentElement.scrollHeight, h = y - roomless() - room.allow;
    if (tall > window.innerHeight) h = Math.max(h, y + window.innerHeight - (tall - room.h));
    setRoom(Math.min(room.h, h));
  }

  /* The page has just become longer. With all the pages on one, the page
     that shows them has the room. */
  function lessRoom() {
    if (OWN) trimRoom();
    else EMBED.grown();
  }

  /* How tall the page is, not counting the room. */
  function tallNow() {
    return view.height() - (view === pageView ? room.h : 0);
  }

  /* Turns "Hide unchanged" on or off. `lead` is whether this is the page
     that is being read, which keeps its place: the first block in view that
     stays is held where it is. A reader in the middle of unchanged text has
     no such block, and gets the strip that takes its place, where the
     arrows put a change. On and off again with no scroll in between ends
     where it began.
     The switch starts over each time: turned on, it folds every stretch
     again, the ones that the reader brought back with "Show" too. */
  function setFold(on, lead) {
    var root = document.documentElement, was = root.hasAttribute(FOLD_ATTR);
    /* With all the pages on one, the page that shows them looks after the
       room (see allFold()). */
    var own = OWN && !all.on;
    fold.on = on;
    if (fold.btn) fold.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (api.state !== 'changed') return;
    if (on && !was && fold.touched) {
      fold.open = new WeakSet();
      fold.touched = false;
      if (fold.laid && !fold.blind) {
        /* Worked out again while the page is whole, and not shown yet. The
           page around a frame of "Side by side" asked for this, and compares
           the two frames afterwards (see sideFold()). */
        fold.on = false;
        fold.told = true;
        layFolds();
        fold.told = false;
        fold.on = true;
      }
    }
    /* Laid out while the page had no layout: once more, now that it has. */
    if (!fold.laid || fold.blind) {
      layFolds();
      was = root.hasAttribute(FOLD_ATTR);
    }
    if (was === on) return;
    closeCard();
    if (tip) tip.hidden = true;
    function turn() {
      if (on) showFolds();
      else hideFolds();
      if (fitBox) fitBox();
      /* A frame is as tall as its page, which has just changed. */
      if (EMBED) EMBED.fit();
    }
    trail = null;
    if (!lead) {
      if (own) roomBefore(on);
      turn();
      /* A page that isn't being read doesn't hold its window, and the whole
         page needs no room. */
      if (own && on) trimRoom();
      else if (own) setRoom(0);
      fold.trail = null;
      jump.index = -1;
      return;
    }
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    var y = view.y(), h = tallNow(), t = fold.trail;
    var same = !!t && t.on === was && Math.abs(t.y - y) <= 1 && t.h === h;
    anchor(false);
    var place = on ? placeFor('.sdiff-folded', null) : placeFor('.sdiff-fold', '.sdiff-folded');
    if (on && (!place || place.far)) {
      /* Nothing in view stays: the reader is in unchanged text, and gets the
         strip that takes its place. */
      var at = seen(), run = null, p;
      for (p = at && at.el; p && p !== liveRoot && !run; p = p.parentElement) run = fold.byEl.get(p);
      if (run) place = { el: run.strip, edge: 'top', at: view.line(), or: place };
    }
    if (own) roomBefore(on);
    turn();
    if (same && tallNow() === t.from.h) view.to(t.from.y);
    else place = settle(place);
    if (own) trimRoom();
    if (DEBUG) api.place = place;
    anchor(true);
    fold.trail = { on: on, y: view.y(), h: tallNow(), from: { y: y, h: h } };
    if (there) jump.y = view.y();
    else jump.index = -1;
    refreshCount();
    refreshComments();
  }
  if (DEBUG) {
    api.fold = function () {
      return { on: fold.on, shows: document.documentElement.hasAttribute(FOLD_ATTR), runs: fold.runs.length, blind: fold.blind, laid: fold.laid };
    };
  }

  /* A link to a heading of this page: a heading that is folded away comes
     back first, so that the link has somewhere to go. */
  document.addEventListener('click', function (ev) {
    if (!fold.runs.length) return;
    var a = ev.target.closest && ev.target.closest('a[href^="#"]'), id = a ? a.getAttribute('href').slice(1) : '', el = null;
    if (!id) return;
    try { el = document.getElementById(decodeURIComponent(id)); } catch (e) { el = null; }
    if (el && liveRoot.contains(el)) reveal(el);
  }, true);

  /* ------------------------------------------ the pages the branch changes --
     The build lists the pages that the branch changes (see
     layouts/partials/staging-diff-pages.html). With that list the bar starts
     with "Page 2 of 5" and a button on each side of it, which go to the
     previous and the next of those pages. A reviewer can then go through the
     whole branch from one link. A button that has a page to go to is yellow.
     On the first page the "previous" button has none, and on the last page
     the "next" button has none. The label opens the list, to go straight to
     any page. On a page that isn't in the list, the label says how many
     pages there are and opens the same list.

     A reviewer presses "next page" again and again, so that button has to be
     in the same place on every page, whatever else the bar holds: a count
     and three modes on one page, "New page" on the next. That is why these
     buttons come first, why the bar's left edge is fixed (see the style
     sheet), and why they take the bottom row when the bar needs two. */

  var pagesEl = null, pagesBtn = null, listEl = null;
  /* The label's text, and the buttons for the page before and the page
     after: with all the pages on this one they follow the page that is
     being read (see paintAll()). */
  var pagesLabel = null, pageLinks = [null, null];

  /* Only addresses of this staging site are taken from the list. */
  function usable(list) {
    if (!Array.isArray(list)) return null;
    var out = [];
    list.forEach(function (p) {
      if (p && typeof p.url === 'string' && p.url.indexOf(NEW_ROOT) === 0) {
        out.push({ url: p.url, title: collapse(String(p.title || '')), status: p.status, file: typeof p.file === 'string' ? p.file : '' });
      }
    });
    return out;
  }

  /* This page's place in the list, or -1. */
  function placeOf() {
    var me = dirPath(here);
    for (var i = 0; i < pages.length; i++) if (dirPath(pages[i].url) === me) return i;
    return -1;
  }

  /* A page of the list is opened with this page's query string. A reviewer
     who added one to get past a cache keeps it on the way through the pages. */
  function addressOf(p) {
    return p.url + location.search;
  }

  function pageLink(dir) {
    var a = make('a', 'sdiff-btn sdiff-page-link');
    a.innerHTML = icon(dir < 0 ? 'M10 4 6 8l4 4' : 'M6 4l4 4-4 4');
    aimPageLink(a, dir, pageAt);
    /* With all the pages on this one, the button scrolls to the page (see
       goToSection()). Its address still leads there, for a new tab. */
    a.addEventListener('click', function (ev) {
      if (!all.on || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      if (a.getAttribute('aria-disabled') !== 'true') goToSection(all.cur + dir);
    });
    return a;
  }

  /* Points a page button at the page before or after the one at `from`. */
  function aimPageLink(a, dir, from) {
    var to = pages[from + dir], name = dir < 0 ? 'Previous page' : 'Next page';
    if (to) {
      a.href = addressOf(to);
      a.title = name + ': ' + to.title;
      a.setAttribute('aria-label', name + ': ' + to.title);
      a.removeAttribute('role');
      a.removeAttribute('aria-disabled');
    } else {
      a.removeAttribute('href');
      a.setAttribute('role', 'link');
      a.setAttribute('aria-disabled', 'true');
      a.setAttribute('aria-label', name);
      a.title = dir < 0 ? 'This is the first of the changed pages' : 'This is the last of the changed pages';
    }
  }

  /* Whether the list gives this page any page buttons: there is nowhere to
     go from the only page of a list. */
  function hasPageButtons() {
    return !!pages && pages.length > 0 && !(pages.length === 1 && placeOf() === 0);
  }

  /* Called when the bar is built and when the list arrives, whichever is
     later. */
  function addPages() {
    if (pagesEl || !bar || !pages) return;
    var n = pages.length;
    pageAt = placeOf();
    if (!hasPageButtons()) return;

    pagesEl = make('span', 'sdiff-pages');
    pagesEl.setAttribute('role', 'group');
    pagesEl.setAttribute('aria-label', 'Pages that this branch changes');
    pagesBtn = button('sdiff-pages-btn', '');
    pagesBtn.title = 'Show the pages that this branch changes';
    pagesBtn.setAttribute('aria-expanded', 'false');
    /* The label shares its cell with a hidden copy of its longest form, as
       the count of changes does, so it is as wide on every page. */
    var slot = make('span', 'sdiff-pages-slot'), label = make('span'), size = make('span', 'sdiff-pages-size');
    var zeros = '0'.repeat(String(n).length);
    if (pageAt >= 0) {
      label.textContent = 'Page ' + (pageAt + 1) + ' of ' + n;
      size.textContent = 'Page ' + zeros + ' of ' + zeros;
    } else {
      label.textContent = size.textContent = n + (n === 1 ? ' changed page' : ' changed pages');
    }
    size.setAttribute('aria-hidden', 'true');
    slot.appendChild(label);
    slot.appendChild(size);
    pagesBtn.appendChild(slot);
    pagesBtn.insertAdjacentHTML('beforeend', icon('M4.5 9.5 8 6l3.5 3.5'));
    pagesBtn.addEventListener('click', function () { toggleList(); });
    pagesLabel = label;

    if (pageAt >= 0) pagesEl.appendChild((pageLinks[0] = pageLink(-1)));
    pagesEl.appendChild(pagesBtn);
    if (pageAt >= 0) pagesEl.appendChild((pageLinks[1] = pageLink(1)));
    bar.insertBefore(pagesEl, bar.firstChild);
    bar.classList.add('sdiff-paged');

    /* What decides between one row and two can change at any time. */
    window.addEventListener('resize', fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    if (window.MutationObserver) {
      /* The AI pane docks beside the page and takes room from the bar. It
         says so with a class and a width on the root element. */
      var root = document.documentElement, pane = '';
      new MutationObserver(function () {
        var now = root.classList.contains('ai-pane-docked') + ' ' + root.style.getPropertyValue('--ai-pane-w');
        if (now === pane) return;
        pane = now;
        fit();
      }).observe(root, { attributes: true, attributeFilter: ['class', 'style'] });
    }
    /* A list that arrives after the count: make its room now (see reserve()). */
    if (countSlot && api.state === 'changed') refreshCount();
    fit();
  }

  /* The page buttons and the rest of the bar are on one row when the window
     has room for both, and on two rows when it hasn't. */
  function fit() {
    if (!pagesEl) return;
    /* The style sheet places the bar's left edge from the window's width with
       the scrollbar included. The width without it changes while a page is
       open: on redis.io the chat widget takes the window's scrollbar away
       about a second after the page opens. */
    bar.style.setProperty('--sdiff-win', window.innerWidth + 'px');
    var open = listEl && !listEl.hidden;
    if (open) listEl.hidden = true;
    bar.classList.remove('sdiff-bar-rows', 'sdiff-bar-tight');
    /* Too long by less than the bar's padding, the last part reaches into the
       padding and nothing overflows, so its edge is looked at as well. The
       last part that shows: the one for the comments is hidden in a narrow
       window. */
    var last = barMain.lastElementChild;
    while (last && !last.getClientRects().length) last = last.previousElementSibling;
    var edge = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
    function tooLong() {
      return bar.scrollWidth > bar.clientWidth + 1 || (!!last && last.getBoundingClientRect().right > edge + 0.5);
    }
    /* First "Hide unchanged" as an icon, which may be all it takes (a bar
       with the "behind main" warning in a window of 1500px). */
    if (tooLong()) {
      bar.classList.add('sdiff-bar-tight');
      if (tooLong()) {
        bar.classList.remove('sdiff-bar-tight');
        bar.classList.add('sdiff-bar-rows');
      }
    }
    if (open) {
      listEl.hidden = false;
      sizeList();
    }
  }

  /* The list is above the bar, and no taller than the room there. */
  function sizeList() {
    listEl.style.maxHeight = Math.max(120, Math.min(460, bar.getBoundingClientRect().top - 24)) + 'px';
  }

  function buildList() {
    listEl = make('nav', 'sdiff-list');
    listEl.id = 'sdiff-list';
    listEl.setAttribute('aria-label', 'Pages that this branch changes');
    listEl.hidden = true;
    var head = make('div', 'sdiff-list-head');
    head.textContent = pages.length === 1 ? 'This branch changes 1 page' : 'This branch changes ' + pages.length + ' pages';
    listEl.appendChild(head);
    var ol = make('ol', 'sdiff-list-items');
    pages.forEach(function (p, i) {
      var li = make('li'), a = make('a', 'sdiff-list-link');
      var path = p.url.slice(NEW_ROOT.length).replace(/\/$/, '') || '/';
      a.href = addressOf(p);
      if (i === pageAt) a.setAttribute('aria-current', 'page');
      /* With all the pages on this one, the list scrolls to the page. */
      a.addEventListener('click', function (ev) {
        if (!all.on || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        toggleList(false);
        goToSection(i);
      });
      var num = make('span', 'sdiff-list-n'), title = make('span', 'sdiff-list-title'), where = make('span', 'sdiff-list-path');
      num.textContent = i + 1;
      num.setAttribute('aria-hidden', 'true');
      title.textContent = p.title || path;
      where.textContent = path;
      a.appendChild(num);
      a.appendChild(title);
      if (p.status === 'A') {
        var tag = make('span', 'sdiff-list-tag');
        tag.textContent = 'New';
        a.appendChild(tag);
      }
      a.appendChild(where);
      li.appendChild(a);
      ol.appendChild(li);
    });
    listEl.appendChild(ol);
    /* After the pages, under a line: the option that puts all of them on
       this page (see "all the pages on one page"). */
    if (canAll()) {
      var foot = make('div', 'sdiff-list-foot');
      foot.appendChild(allButton());
      listEl.appendChild(foot);
    }
    pagesEl.appendChild(listEl);
    pagesBtn.setAttribute('aria-controls', listEl.id);
    markList();
  }

  function toggleList(open) {
    if (!listEl) buildList();
    if (open === undefined) open = listEl.hidden;
    if (open === !listEl.hidden) return;
    /* The numbers of comments that waited for the list to be closed. */
    if (open) markList();
    listEl.hidden = !open;
    pagesBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      sizeList();
      /* The row of the page that is being read, which is this page unless
         all the pages are on it. */
      var rows = listEl.querySelectorAll('.sdiff-list-link'), at = all.on ? all.cur : pageAt, k;
      for (k = 0; k < rows.length; k++) {
        if (k === at) rows[k].setAttribute('aria-current', 'page');
        else rows[k].removeAttribute('aria-current');
      }
      /* Bring that row into view, inside the list only. */
      var cur = listEl.querySelector('[aria-current]');
      if (cur) listEl.scrollTop = cur.offsetTop - (listEl.clientHeight - cur.offsetHeight) / 2;
      document.addEventListener('click', listAway, true);
      document.addEventListener('keydown', listKey);
    } else {
      document.removeEventListener('click', listAway, true);
      document.removeEventListener('keydown', listKey);
    }
  }

  function listAway(ev) {
    if (!pagesEl.contains(ev.target)) toggleList(false);
  }

  function listKey(ev) {
    if (ev.key !== 'Escape') return;
    toggleList(false);
    pagesBtn.focus();
  }

  /* ------------------------------------------ all the pages on one page --
     "Show all on one page", the last thing in the list of the branch's
     pages, shows every page that the branch changes on this page, one after the
     other in the order of the list, so a reviewer can read the whole branch
     in one scroll. Pressing it again goes back to one page. The choice lasts
     for the tab, as the mode does.

     This page stays what it is, at its place in the order. Each of the other
     pages is in a frame. The frame holds the page as the staging site serves
     it: this script fetches it, takes out the scripts that must not run once
     more for every page (see prepare()), and writes it into the frame. So
     the frame has the page's own address, styles and scripts, with nothing
     that could clash between two pages, and it runs this script again, which
     marks that page's changes and comments there as it does here. A frame is
     as tall as its page and never scrolls. The style sheet hides a page's
     header, menus and footer in a frame.

     There is one bar, this page's. Its page label says "All pages". Its
     count is for the whole branch: the changes of every page added up, and
     the number of the change that the reader is on among all of them (see
     tally()). The arrows go through the changes of the page that is being
     read, which is the one at the place in the window where the arrows put
     a change, and then on to the next page that has any. A change of mode
     changes every page, and keeps the reader's paragraph where it is. For
     that, each page's script gives this one a few functions (see `remote`),
     and asks this one where the window is (see frameView()).

     A frame is loaded when the reader comes near it. After that the others
     load one by one, so a branch with many pages doesn't ask for them all at
     once. */

  var VIEW_KEY = 'sdiff-view', ARRIVE_KEY = 'sdiff-arrive', ALL_KEY = 'sdiff-all-place';
  /* How many frames load at a time, and how many load without the reader
     coming near them. The bar's count has its total once every page has
     loaded, so a branch with more pages than that shows "…" for it until
     the reader has been through them. */
  var LOADS = 2, EAGER = 40;
  var allBtn = null;
  /* What the bar said before it got controls for the other pages (see
     needControls()). */
  var plain = null;
  /* A page that the arrows are going to and that is still loading, and what
     to do when it is there (see waitFor()). */
  var pending = null;
  /* A page that the reader has just been taken to with a page button or the
     list, or -1. It is the page that is being read until the reader
     scrolls. */
  var picked = -1;
  /* What the window still owes the page that is being read, in fractions
     of a pixel (see resize()). */
  var owed = { to: null, by: 0 };
  var busy = 0, mostMarks = 0, watching = false, paintTimer = 0;

  /* Whether the view was on when this tab last showed a page of the branch,
     and where to land when the reader has just pressed it off while reading
     this page in another page's view (see leaveTo()). */
  var wantAll = false, arrive = null;
  if (!EMBED) {
    try {
      wantAll = sessionStorage.getItem(VIEW_KEY) === 'all';
      arrive = JSON.parse(sessionStorage.getItem(ARRIVE_KEY));
      sessionStorage.removeItem(ARRIVE_KEY);
      if (!arrive || arrive.path !== dirPath(here) || revisit || !(Date.now() - arrive.at < 60000)) arrive = null;
    } catch (e) {
      arrive = null;
    }
  }

  /* What this page's script does for the bar that works for it: its own
     bar, or the bar of the page that shows it in a frame. */
  var remote = {
    state: function () { return api.state; },
    count: function () {
      return { at: shown, n: api.count || 0, marks: liveRoot.querySelectorAll('.sdiff-m').length };
    },
    /* To the next change that way. False when this page has no more. */
    step: function (dir) { return step(dir, true); },
    /* To the first change, or to the last. */
    enter: enter,
    /* `lead` is whether this is the page that is being read, which keeps
       its place. Another page only changes. */
    mode: function (next, lead) {
      if (lead) {
        setMode(next, false);
        return;
      }
      mode = next;
      closeCard();
      if (tip) tip.hidden = true;
      document.documentElement.setAttribute(MODE_ATTR, next);
      if (fitBox) fitBox();
      MODES.forEach(function (m) {
        if (modeButtons[m]) modeButtons[m].setAttribute('aria-pressed', m === next ? 'true' : 'false');
      });
      trail = null;
      jump.index = -1;
    },
    /* "Hide unchanged", on or off. `lead` as for the mode. */
    fold: function (on, lead) { setFold(on, !!lead); },
    /* For the page around a frame of "Side by side", which keeps the two
       frames folded alike (see matchFolds() and sameOpen()).
       - keep(): these blocks show on the other side, so they stay here too.
       - show(): the stretches that these blocks are in come back.
       - showBetween(): every stretch between two blocks comes back. */
    keep: function (els) {
      var more = false;
      els.forEach(function (el) {
        for (var p = el; p && p !== liveRoot; p = p.parentElement) {
          if (!fold.open.has(p)) {
            fold.open.add(p);
            more = true;
          }
        }
      });
      if (!more) return;
      fold.touched = true;
      fold.told = true;
      layFolds();
      fold.told = false;
    },
    show: function (els) {
      fold.told = true;
      els.forEach(reveal);
      fold.told = false;
    },
    /* Scrolls the frame's window, for the frame that follows the other. A
       folded page that is too short to go that far gets the room (see
       "room" in "hiding what didn't change"). */
    to: function (y) {
      var root = document.documentElement;
      var tight = root.hasAttribute(FOLD_ATTR) && y > root.scrollHeight - window.innerHeight;
      if (tight) roomBefore(true);
      window.scrollTo({ top: y, behavior: 'instant' });
      if (tight) trimRoom();
    },
    showBetween: function (a, b) {
      fold.told = true;
      fold.runs.slice().forEach(function (run) {
        var s = run.strip;
        if (!s.isConnected) return;
        if (a && !(a.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
        if (b && !(b.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_PRECEDING)) return;
        openRun(run, false);
      });
      fold.told = false;
    },
    comments: commentsNow,
    stepComment: function (dir) { return stepComment(dir, true); },
    enterComment: function (dir) {
      return threads.length ? goToComment(dir > 0 ? 0 : threads.length - 1, dir, true) : false;
    },
    close: function () {
      closeCard();
      if (tip) tip.hidden = true;
    },
    /* A press somewhere else, in another document: a card that was opened
       with a press goes. */
    away: function (target) {
      if (card && cardPinned && !(target && target.closest && target.closest('.sdiff-cmt-card,.sdiff-cmt,.sdiff-cmts'))) closeCard();
    },
    place: placeNow,
    at: blockTop,
    go: goPlace,
    /* To a heading of this page, for a link of its "On this page" that is
       pressed in the window (see "the site's menus"). */
    heading: toHeading,
    /* Counts the changes again. A page that was compared while its frame
       wasn't showing has had no layout to count them by. */
    recount: function () { refreshCount(); }
  };
  api.remote = remote;

  /* Which block the reader is on, and how high in the window it is: the
     first block that starts in view, or else the one that is across the top
     of the window. The block is named by its number among the elements of
     the page as Hugo wrote it, which is the same every time the page is
     loaded, so the same block can be found in another view of the page. */
  function placeNow() {
    var els = newRoot.getElementsByTagName('*'), top = view.top(), bottom = view.bottom();
    var k = -1, at = 0, i, live, r;
    var folded = document.documentElement.hasAttribute(FOLD_ATTR);
    for (i = 0; i < els.length; i++) {
      if (!BLOCK[els[i].localName]) continue;
      live = toLive.get(els[i]);
      r = live && live.isConnected ? live.getClientRects()[0] : null;
      if (!r || r.bottom - r.top < 1 || r.bottom <= top || r.top >= bottom) continue;
      /* What is in a row that is folded away has a box, and doesn't show
         (see "hiding what didn't change"). */
      if (folded && live.closest('.sdiff-folded')) continue;
      k = i;
      at = r.top;
      if (r.top >= top) break;
    }
    if (k < 0) return null;
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    return { block: k, top: at + view.off(), shown: shown, stop: there ? jump.index : -1 };
  }

  /* How high in the window a block is (see placeNow()), or null when it
     doesn't show. */
  function blockTop(k) {
    var el = k >= 0 ? toLive.get(newRoot.getElementsByTagName('*')[k]) : null;
    var r = el && el.isConnected ? el.getClientRects()[0] : null;
    return r ? r.top + view.off() : null;
  }

  /* Puts the reader back on a block (see placeNow()), as high in the window
     as it was, with the label and the arrows as they were. Returns whether
     the block was found. */
  function goPlace(rec) {
    var el = rec && rec.block >= 0 ? toLive.get(newRoot.getElementsByTagName('*')[rec.block]) : null;
    /* A block that is folded away here comes back: the reader was on it. */
    if (el && el.isConnected) reveal(el);
    var r = el && el.isConnected ? el.getClientRects()[0] : null;
    if (!r) return false;
    /* A folded page may be too short to go that far (see "room" in "hiding
       what didn't change"). */
    var tight = OWN && !all.on && document.documentElement.hasAttribute(FOLD_ATTR);
    if (tight) roomBefore(true);
    view.by(r.top + view.off() - rec.top);
    if (tight) trimRoom();
    if (api.state === 'changed') {
      var list = changes();
      if (rec.stop >= 0 && rec.stop < list.length) {
        jump.index = rec.stop;
        jump.y = view.y();
        refreshCount(rec.stop, list);
      } else {
        jump.index = -1;
        refreshCount(rec.shown >= 0 ? rec.shown : undefined, list);
      }
    }
    return true;
  }

  /* Lands on a block (see goPlace()), and goes back to it while the rest of
     the page arrives, unless the reader has moved since. `or` is what to do
     when the block isn't there. */
  function arriveAt(rec, or) {
    anchor(false);
    var went = goPlace(rec) ? view.y() : null;
    function again() {
      if (went !== null && Math.abs(view.y() - went) < 3 && goPlace(rec)) went = view.y();
    }
    function settled() {
      again();
      whenCalm(function () {
        again();
        anchor(true);
      });
    }
    if (went === null) {
      anchor(true);
      if (or) or();
      return;
    }
    if (document.readyState === 'complete') whenStill(settled);
    else window.addEventListener('load', function () { whenStill(settled); });
  }

  /* In a frame: what the other scripts of this page and its links do to the
     window, they do to the window of the page around it. */
  /* Goes to a heading of this page. */
  function toHeading(id) {
    var el = null;
    try { el = document.getElementById(decodeURIComponent(id)); } catch (e) { el = null; }
    if (el) reveal(el);
    if (!el || !el.getClientRects().length) return false;
    scrollToY(el.getBoundingClientRect().top + view.base());
    return true;
  }

  function setUpEmbed() {
    /* The code tabs scroll the window to keep a tab where it was. A frame of
       "Side by side" scrolls itself, and they scroll that. */
    if (!SIDE) {
      window.scrollTo = function (a, b) {
        var y = a && typeof a === 'object' ? a.top : b;
        if (typeof y === 'number' && isFinite(y)) view.by(y - window.pageYOffset);
      };
      window.scrollBy = function (a, b) {
        var d = a && typeof a === 'object' ? a.top : b;
        if (typeof d === 'number' && isFinite(d)) view.by(d);
      };
    }
    document.addEventListener('click', function (ev) {
      EMBED.away(ev.target);
      /* A link to a heading of this page goes to the heading. Every other
         link opens in the window (see prepare()). In a frame of "Side by
         side" the page around it opens the link (see openFromPane()). */
      var a = ev.target.closest && ev.target.closest('a[href]'), href = a ? a.getAttribute('href') : '';
      if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      if (href.charAt(0) !== '#') {
        if (!SIDE) return;
        ev.preventDefault();
        EMBED.open(a.href);
        return;
      }
      ev.preventDefault();
      toHeading(href.slice(1));
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') EMBED.escape();
    });
  }
  if (EMBED) setUpEmbed();

  /* ---- from here on: the page that shows the others ---- */

  /* One of the branch's pages, and not the only one, can show the others. */
  function canAll() {
    return !EMBED && !!pages && pageAt >= 0 && pages.length > 1;
  }

  /* The option, for the end of the list of pages (see buildList()). It
     looks like the pages' rows, and has a tick while all the pages show.
     The tick's room is there without it, so the words don't move. The list
     stays open when the option is pressed, so the reader sees that it took:
     with this page's article kept where it is, nothing else in the window
     may have changed. The option is off until this page has been compared:
     the view is built around what that found. */
  function allButton() {
    var words = make('span');
    allBtn = make('button', 'sdiff-all-btn');
    allBtn.type = 'button';
    allBtn.innerHTML = '<span class="sdiff-all-tick">' + icon('M3.5 8.5l3 3 6-7') + '</span>';
    words.textContent = 'Show all on one page';
    allBtn.appendChild(words);
    allBtn.disabled = !api.done;
    allBtn.addEventListener('click', function () {
      if (all.on) closeAll();
      else openAll();
    });
    paintAllButton();
    return allBtn;
  }

  /* The list may never have been opened, and then there is no button yet. */
  function paintAllButton() {
    if (!allBtn) return;
    allBtn.setAttribute('aria-pressed', all.on ? 'true' : 'false');
    allBtn.title = all.on ? 'Go back to one page at a time' :
      'Show all the pages that this branch changes on this page, one after the other';
  }

  /* Where this page's article starts, as a place on the page. */
  function origin() {
    return liveRoot.getBoundingClientRect().top + window.pageYOffset;
  }

  /* This page's window while the other pages are on it: its places are
     counted from the top of its article (see "the window"). */
  var hostView = {
    y: function () { return -liveRoot.getBoundingClientRect().top; },
    base: function () { return -liveRoot.getBoundingClientRect().top; },
    to: function (y) { moveTo(y + origin()); },
    by: moveBy,
    top: headerBottom,
    bottom: pageView.bottom,
    line: ownLead,
    lead: ownLead,
    off: pageView.off,
    clamp: function (y) {
      var o = origin();
      return ownClamp(y + o) - o;
    },
    height: function () { return liveRoot.getBoundingClientRect().height; },
    listen: onScroll
  };

  /* The window of a page in a frame (see "the window"). The frame doesn't
     scroll, so a place in its document is as far down the frame as it is
     down its page, and the window is over the frame wherever this page's
     window is. */
  function frameView(s) {
    function top() { return s.frame.getBoundingClientRect().top; }
    return {
      y: function () { return -top(); },
      base: function () { return 0; },
      to: function (y) { moveTo(y + top() + window.pageYOffset); },
      by: moveBy,
      top: function () { return headerBottom() - top(); },
      bottom: function () { return window.innerHeight - top(); },
      line: function () { return ownLead() - top(); },
      lead: ownLead,
      off: top,
      clamp: function (y) {
        var o = top() + window.pageYOffset;
        return ownClamp(y + o) - o;
      },
      height: function () { return s.h; },
      listen: onScroll
    };
  }

  /* What this page gives the script of a page in a frame (see EMBED). */
  function forFrame(s) {
    return {
      path: dirPath(s.page.url),
      view: frameView(s),
      /* The page has become taller or shorter. */
      fit: function () { fitFrame(s); },
      /* The page has brought folded text back, so this page may need less
         room after its last page (see "hiding what didn't change"). */
      grown: function () { trimRoom(); },
      /* The bar's part for the comments, for the card of a comment that has
         no place on its page. */
      part: function () { return cmtPart; },
      /* What the page says about its changes or comments is different now. */
      changed: function () {
        if (pending && pending.s === s) waitOver(s);
        /* Whichever page it is: the bar's count adds up every page's. */
        if (all.on) paintSoon();
      },
      /* The page has been compared, and `r` is its `remote`. */
      ready: function (r) {
        s.remote = r;
        frameReady(s);
      },
      away: function (target) { awayFrom(s, target); },
      escape: closeEvery
    };
  }

  if (!EMBED) {
    window.__sdiffAll = {
      join: function (frame) {
        var found = null;
        (all.secs || []).forEach(function (s) { if (s.frame === frame) found = s; });
        if (found) return forFrame(found);
        ['old', 'new'].forEach(function (k) {
          if (side.panes && side.panes[k].frame === frame) found = side.panes[k];
        });
        return found ? forPane(found) : null;
      }
    };
  }

  /* The strip above each page: which page it is, and where it lives. */
  function sectionHead(s) {
    var head = make('div', 'sdiff-sec-head'), n = make('span', 'sdiff-sec-n'), path = make('span', 'sdiff-sec-path'), tag;
    n.textContent = 'Page ' + (s.i + 1) + ' of ' + pages.length;
    path.textContent = s.page.url.slice(NEW_ROOT.length).replace(/\/$/, '') || '/';
    head.appendChild(n);
    head.appendChild(path);
    if (s.page.status === 'A') {
      tag = make('span', 'sdiff-sec-tag');
      tag.textContent = 'New page';
      head.appendChild(tag);
    }
    return head;
  }

  /* The pages before this one go above its article, and the ones after it
     go below, in the column that the article is in. */
  function buildAll() {
    var col = liveRoot.parentElement;
    all.before = make('div', 'sdiff-ui sdiff-all');
    all.after = make('div', 'sdiff-ui sdiff-all');
    all.before.hidden = all.after.hidden = true;
    all.secs = pages.map(function (p, i) {
      var s = { i: i, page: p, host: i === pageAt, state: 'idle', remote: null, h: 0, held: false };
      s.head = sectionHead(s);
      if (s.host) {
        s.state = 'ready';
        s.remote = remote;
        /* This page's strip is the last thing above it. */
        all.before.appendChild(s.head);
        return s;
      }
      s.el = make('section', 'sdiff-sec');
      s.el.setAttribute('aria-label', p.title || p.url);
      s.body = make('div', 'sdiff-sec-body');
      s.el.appendChild(s.head);
      s.el.appendChild(s.body);
      note(s, 'Loading this page…');
      (i < pageAt ? all.before : all.after).appendChild(s.el);
      return s;
    });
    /* A column that lays its content out in a row would put the pages
       beside the article. */
    var cs = getComputedStyle(col);
    if (/flex|grid/.test(cs.display) && !/^column/.test(cs.flexDirection)) col.classList.add('sdiff-all-row');
    col.insertBefore(all.before, col.firstChild);
    col.appendChild(all.after);
  }

  /* What a page's place says while the page isn't there. */
  function note(s, text) {
    if (!s.note) {
      s.note = make('p', 'sdiff-sec-note');
      s.body.insertBefore(s.note, s.body.firstChild);
    }
    s.note.textContent = text;
  }

  /* Scripts in a page's <head> that a frame runs: the ones that draw part
     of the article. The rest of what is there counts visits, or belongs to
     the window (the chat pane, the console that "Try it" opens), and must
     not run once more for every frame. */
  var HEAD_OK = /\/js\/(codetabs|commands-filters|integrations-filters)\.js(\?|$)/;
  /* Addresses that serve libraries and nothing else. */
  var LIBRARY = /^https:\/\/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com)\//;

  /* Makes a fetched page ready to be written into a frame. Returns false
     for a page that has no article. */
  function prepare(doc, url) {
    var root = pickRoot(doc);
    if (!root) return false;
    strip(doc, url);
    /* The style sheet hides everything but the article (see "a page in a
       frame" there). The article itself is left as it is: it is what gets
       compared. */
    var html = doc.documentElement;
    html.classList.add('sdiff-embed', root.localName === 'section' ? 'sdiff-embed-prose' : 'sdiff-embed-main');
    for (var el = root.parentElement; el && el !== html; el = el.parentElement) el.classList.add('sdiff-embed-path');
    /* A page of the other theme, dark among light or light among dark. */
    if (isDark(doc) !== isDark(document)) html.classList.add('sdiff-embed-boxed');
    /* A link in the page leads the window there, not the frame. */
    var base = doc.createElement('base');
    base.setAttribute('target', '_top');
    doc.head.insertBefore(base, doc.head.firstChild);
    return true;
  }

  /* Takes out of a fetched page the scripts that a frame must not run. */
  function strip(doc, url) {
    var scripts = doc.querySelectorAll('script'), i, s, src, own, keep;
    for (i = 0; i < scripts.length; i++) {
      s = scripts[i];
      src = s.getAttribute('src');
      own = false;
      if (src) {
        try { own = new URL(src, url).origin === location.origin; } catch (e) { own = false; }
      }
      if (doc.head.contains(s)) {
        keep = src ? (own && HEAD_OK.test(src)) || (LIBRARY.test(src) && /mathjax/i.test(src))
          : /^\s*window\.(HUGO_BASEURL|MathJax)\s*=/.test(s.textContent);
      } else {
        /* In the body, a script of the site or of a library draws something
           (tabs, a diagram). Another site's script there is a form's or a
           tracker's. */
        keep = !src || own || LIBRARY.test(src);
      }
      if (!keep) s.remove();
    }
    /* Nothing is fetched ahead for a script that won't run. */
    var links = doc.querySelectorAll('link[rel~="preload"][as="script"],link[rel~="modulepreload"],link[rel~="prefetch"],link[rel~="preconnect"],link[rel~="dns-prefetch"]');
    for (i = 0; i < links.length; i++) links[i].remove();
  }

  function isDark(doc) {
    return !!doc.body && doc.body.classList.contains('iris-dark');
  }

  function writeFrame(s, doc) {
    var f = make('iframe', 'sdiff-frame');
    if (doc.documentElement.classList.contains('sdiff-embed-boxed')) f.classList.add('sdiff-frame-boxed');
    f.title = s.page.title || 'One of the pages that this branch changes';
    f.setAttribute('scrolling', 'no');
    s.frame = f;
    s.h = 0;
    s.body.appendChild(f);
    var win = f.contentWindow, d = win.document;
    d.open();
    /* The frame's page gets its own address, for its scripts that read it. */
    try { win.history.replaceState(null, '', addressOf(s.page)); } catch (e) { /* it has this page's, then */ }
    d.write('<!doctype html>' + doc.documentElement.outerHTML);
    d.close();
  }

  function loadSection(s) {
    if (s.host || s.state !== 'idle') return;
    s.state = 'loading';
    busy++;
    var url = addressOf(s.page);
    s.timer = setTimeout(function () { failed(s); }, 30000);
    fetch(url, { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      if (prepare(doc, new URL(url, location.href).href)) writeFrame(s, doc);
      else failed(s, 'This page has no article to compare, so it isn’t shown here.');
    }).catch(function () {
      failed(s);
    });
  }

  function failed(s, why) {
    if (s.state !== 'loading') return;
    clearTimeout(s.timer);
    s.state = 'failed';
    busy = Math.max(0, busy - 1);
    resize(s, function () {
      if (s.frame) s.frame.remove();
      s.frame = null;
      note(s, (why || 'This page didn’t load.') + ' ');
      var a = make('a');
      a.href = addressOf(s.page);
      a.textContent = 'Open the page';
      s.note.appendChild(a);
    });
    if (pending && pending.s === s) waitOver(s);
    if (all.on) paintAll();
    pump();
  }

  /* The page in the frame has been compared. */
  function frameReady(s) {
    if (s.state !== 'loading') return;
    clearTimeout(s.timer);
    s.state = 'ready';
    busy = Math.max(0, busy - 1);
    resize(s, function () {
      if (s.note) s.note.remove();
      s.note = null;
      s.frame.classList.add('sdiff-frame-on');
      /* The mode may have changed while the page was loading, and so may
         "Hide unchanged". */
      s.remote.mode(mode, false);
      s.remote.fold(fold.on, false);
      setHeight(s);
    });
    /* Whatever makes the page taller or shorter from now on: a picture that
       arrives, a tab, a diagram that is drawn. */
    var Watch = s.frame.contentWindow.ResizeObserver, d = s.frame.contentDocument;
    if (Watch && d) new Watch(function () { fitFrame(s); }).observe(d.documentElement);
    if (pending && pending.s === s) waitOver(s);
    if (all.on) paintAll();
    pump();
  }

  /* A frame is as tall as its page, or as a card of comments that hangs
     below the page's last lines. */
  function setHeight(s) {
    var d = s.frame && s.frame.contentDocument, root = d && d.documentElement;
    if (!root) return;
    var h = Math.ceil(root.getBoundingClientRect().height), card = d.querySelector('body > .sdiff-cmt-card');
    if (card) h = Math.max(h, Math.ceil(card.getBoundingClientRect().bottom + 12));
    if (h === s.h) return;
    s.h = h;
    s.frame.style.height = h + 'px';
  }

  function fitFrame(s) {
    if (!all.on || s.state !== 'ready' || s.held) return;
    resize(s, function () { setHeight(s); });
  }

  /* Does something that can make one of the pages taller or shorter. A page
     above the one that is being read would push that one down, so the
     window is moved by as much and the reader's text stays where it is. How
     much is read off the page that is being read, not off the one that
     changed: near the end of the page the browser moves the window itself
     when the page gets shorter. */
  function resize(s, change) {
    var el = s.host ? liveRoot : s.el, cur = all.on && s.i < all.cur ? all.secs[all.cur] : null;
    var mark = cur ? (cur.host ? liveRoot : cur.el) : null;
    var tall = el.getBoundingClientRect().height, was = 0;
    s.held = true;
    if (mark) {
      anchor(false);
      /* Where the page should be: where it is, less what the window still
         owes it. The window stops on whole pixels and pages are a fraction
         taller or shorter, so each time leaves a fraction over. Carried to
         the next time, the fractions don't add up to a visible drift when
         twenty pages load above the reader. */
      if (owed.to !== mark) owed = { to: mark, by: 0 };
      was = mark.getBoundingClientRect().top - owed.by;
    }
    change();
    s.held = false;
    if (mark) {
      moveBy(mark.getBoundingClientRect().top - was);
      owed.by = mark.getBoundingClientRect().top - was;
      anchor(true);
    }
    if (fitBox && el.getBoundingClientRect().height !== tall) fitBox();
  }

  /* Loads the pages that are near the window, a few at a time, and then the
     nearest of the others, one at a time. */
  function pump() {
    if (!all.on) return;
    var h = window.innerHeight, near = null, next = null, started = 0, best = Infinity;
    all.secs.forEach(function (s) {
      if (s.host) return;
      if (s.state !== 'idle') {
        started++;
        return;
      }
      var r = s.el.getBoundingClientRect();
      if (!near && r.bottom > -h && r.top < 2 * h) near = s;
      if (Math.abs(s.i - all.cur) < best) {
        best = Math.abs(s.i - all.cur);
        next = s;
      }
    });
    if (near && busy < LOADS) {
      loadSection(near);
      pump();
    } else if (!near && next && !busy && started < EAGER) {
      loadSection(next);
    }
  }

  /* The page that is being read: the last one that starts above the place
     where the arrows put a change. Not when the reader has just been taken
     to a page (see `picked` and `pending`): a short page at the end of the
     branch can't come up that far, and a page that is still loading has
     little of its height yet. */
  function sectionAt() {
    if (pending) return pending.s.i;
    if (picked >= 0) return picked;
    var line = ownLead(), k = 0, i;
    for (i = 0; i < all.secs.length; i++) {
      if ((all.secs[i].el || all.secs[i].head).getBoundingClientRect().top > line) break;
      k = i;
    }
    return k;
  }

  /* Brings a page's strip to the top of the window, under the header, or as
     near to it as the window goes. */
  function toSection(s) {
    var top = (s.el || s.head).getBoundingClientRect().top + window.pageYOffset;
    moveTo(ownClamp(Math.round(top - headerBottom() - 12)));
  }

  /* The page buttons and the list. The page that was asked for is the one
     that is being read from then on, until the reader scrolls. */
  function goToSection(i) {
    var s = all.secs[i];
    if (!s) return;
    pending = null;
    if (s.state === 'idle' || s.state === 'loading') {
      waitFor(s, function () { goToSection(i); });
      return;
    }
    closeEvery();
    toSection(s);
    picked = i;
    all.cur = i;
    paintAll();
    pump();
  }

  function closeEvery() {
    (all.secs || []).forEach(function (s) { if (s.remote) s.remote.close(); });
  }

  /* A press in one document closes the pinned cards of the others. `from`
     is the page that was pressed, or null for this page's own document,
     whose script has seen the press itself. */
  function awayFrom(from, target) {
    (all.secs || []).forEach(function (s) {
      if (s !== from && s.remote && !(from === null && s.host)) s.remote.away(target);
    });
  }

  function paintSoon() {
    if (paintTimer) return;
    paintTimer = setTimeout(function () {
      paintTimer = 0;
      paintAll();
    }, 0);
  }

  /* Whether any page but `s` has comments for the arrows to go to. */
  function commentsElsewhere(s) {
    return all.secs.some(function (t) {
      return t !== s && ((cmtByFile && cmtByFile[t.page.file]) || (t.remote && t.remote.comments().n > 0));
    });
  }

  /* ---- the site's menus ----
     The menu down the side of the page and the column on the other side
     ("Edit this page", "On this page") are in the window, beside every page
     of the view, and each is about one page. They show the page that is
     being read: this page's own, or copies of what another page has in its
     document. A frame doesn't show them, but they are there (see "a page in
     a frame" in the style sheet). */

  var menus = null;
  /* What a page that has no menu, or no column, puts in that place. */
  var NO_MENU = { nodes: null, s: null };

  /* Where a document has them: the menu, and the box in the column on the
     other side. */
  function menuPlaces(doc) {
    var col = doc.querySelector('main > section:not(.prose)');
    return { side: doc.getElementById('sidebar'), box: col ? col.firstElementChild : null };
  }

  /* The menu's parts that are about the page. The button that opens the
     download dialog, and the dialog, are the window's: they stay. */
  function sideParts(side) {
    return Array.prototype.filter.call(side.children, function (el) {
      return !/^(dialog|script|style)$/.test(el.localName) && !el.classList.contains('sdiff-ui') &&
        !el.querySelector('[data-open-download]');
    });
  }

  function setUpMenus() {
    var p = menuPlaces(document);
    menus = {
      side: p.side,
      box: p.box,
      own: {
        side: p.side ? { nodes: sideParts(p.side), s: null } : NO_MENU,
        box: p.box ? { nodes: Array.prototype.slice.call(p.box.children), s: null } : NO_MENU
      }
    };
    menus.sideAt = menus.own.side;
    menus.boxAt = menus.own.box;
    if (p.box) p.box.addEventListener('click', menuClick);
  }

  /* A copy of a part of another page's menus. */
  function menuCopy(el) {
    var copy = document.importNode(el, true), from = el.querySelectorAll('a[href]'), to = copy.querySelectorAll('a[href]'), i;
    /* A link leads where it leads on its own page. */
    for (i = 0; i < to.length; i++) {
      if (from[i].getAttribute('href').charAt(0) !== '#') to[i].setAttribute('href', from[i].href);
    }
    /* A version that is chosen in the menu is chosen for the window's
       address, which is this page's. A copy doesn't offer the choice. */
    Array.prototype.forEach.call(copy.querySelectorAll('.menu__version-selector'), function (v) {
      v.style.display = 'none';
    });
    return copy;
  }

  /* The copies of a page's menus, made when the page is first read. */
  function menusOf(s) {
    if (s.menus) return s.menus;
    var p = menuPlaces(s.frame.contentDocument), set = { side: NO_MENU, box: NO_MENU };
    if (menus.side && p.side) set.side = { nodes: sideParts(p.side).map(menuCopy), s: s };
    if (menus.box && p.box) {
      set.box = { nodes: Array.prototype.map.call(p.box.children, menuCopy), s: s };
      followList(s, p.box, set.box.nodes);
    }
    s.menus = set;
    return set;
  }

  /* The site's script marks the heading that is in the window in a page's
     "On this page", and in a frame it does so on the list that doesn't
     show. The copy is kept the same as that list, so it marks what the
     page's own list marks. */
  function followList(s, box, copies) {
    var from = box.querySelectorAll('#TableOfContents a'), to = [], Watch = s.frame.contentWindow.MutationObserver;
    copies.forEach(function (c) {
      to = to.concat(Array.prototype.slice.call(c.querySelectorAll('#TableOfContents a')));
    });
    if (!from.length || from.length !== to.length) return;
    function follow() {
      for (var i = 0; i < to.length; i++) {
        if (to[i].className !== from[i].className) to[i].className = from[i].className;
      }
    }
    if (Watch) new Watch(follow).observe(box, { attributes: true, attributeFilter: ['class'], subtree: true });
    follow();
  }

  /* The lists of a menu that scroll, as the site's own script finds them. */
  function scrollLists(nodes) {
    var out = [];
    (nodes || []).forEach(function (n) {
      if (n.classList.contains('overflow-y-auto')) out.push(n);
      out = out.concat(Array.prototype.slice.call(n.querySelectorAll('.overflow-y-auto')));
    });
    return out;
  }

  /* Puts a page's menu in the menu's place. Each page's lists keep how far
     the reader scrolled them. A menu that shows for the first time is
     scrolled to its own page's entry, as the site does when a page opens.
     In a narrow window the menu is part of the page and not beside it: it
     is left alone there, because another page's would move the text. */
  function putSide(half, always) {
    var was = menus.sideAt, side = menus.side, end;
    if (!side || half === was) return;
    if (!always && getComputedStyle(side).position !== 'fixed') return;
    menus.sideAt = half;
    was.tops = scrollLists(was.nodes).map(function (l) { return l.scrollTop; });
    (was.nodes || []).forEach(function (n) { n.remove(); });
    end = side.firstChild;
    (half.nodes || []).forEach(function (n) { side.insertBefore(n, end); });
    side.classList.toggle('sdiff-menu-none', !half.nodes);
    scrollLists(half.nodes).forEach(function (l, i) {
      var a;
      if (half.tops) {
        l.scrollTop = half.tops[i] || 0;
        return;
      }
      a = l.querySelector('a.active');
      if (a) l.scrollTop = Math.max(0, a.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop - 20);
    });
  }

  /* The same for the column on the other side. Its box is what scrolls. */
  function putBox(half) {
    var was = menus.boxAt, box = menus.box;
    if (!box || half === was) return;
    menus.boxAt = half;
    was.top = box.scrollTop;
    (was.nodes || []).forEach(function (n) { n.remove(); });
    (half.nodes || []).forEach(function (n) { box.appendChild(n); });
    box.classList.toggle('sdiff-menu-none', !half.nodes);
    box.scrollTop = half.top || 0;
  }

  /* The menus of the page that is being read. A page that didn't load has
     none. For a page that is still on its way, what shows stays until the
     page is there. */
  function paintMenus() {
    var s = all.secs && all.secs[all.cur], set;
    if (!menus) {
      if (!all.on) return;
      setUpMenus();
    }
    if (!all.on || !s || s.host) set = menus.own;
    else if (s.state === 'ready' && s.frame) set = menusOf(s);
    else if (s.state === 'failed') set = { side: NO_MENU, box: NO_MENU };
    else return;
    putSide(set.side, !all.on);
    putBox(set.box);
  }

  /* A press in the copy of another page's column. A link of its "On this
     page" goes to the heading in that page. The button for the download
     dialog has this page's button open it: the dialog is the window's, and
     the copy of a button opens nothing. */
  function menuClick(ev) {
    var half = menus.boxAt, t = ev.target, a, href, own;
    if (!half.s || !t.closest) return;
    if (t.closest('[data-open-download]')) {
      own = (menus.own.box.nodes || []).concat(menus.side ? [menus.side] : []).map(function (n) {
        return n.matches('[data-open-download]') ? n : n.querySelector('[data-open-download]');
      }).filter(Boolean)[0];
      if (own) own.click();
      return;
    }
    a = t.closest('a[href]');
    href = a ? a.getAttribute('href') : '';
    if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    if (href.charAt(0) !== '#') return;
    ev.preventDefault();
    if (half.s.remote && half.s.remote.heading) half.s.remote.heading(href.slice(1));
  }

  /* The changes of the whole branch: how many all the pages have together,
     how many the pages before the one that is being read have, and how many
     marks make them up. A page's changes are counted from where its marks
     are on screen (see clusters()), so a page that isn't there yet has no
     count. Until every page has one, the total is unknown (-1), and so is
     the number before a page that has such a page before it. A new page has
     no marks and adds nothing. */
  function tally() {
    var t = { before: 0, total: 0, marks: 0 }, known = true, upTo = true;
    all.secs.forEach(function (s, i) {
      var r = s.remote, state = r ? r.state() : s.state, c;
      if (state === 'idle' || state === 'loading') {
        known = false;
        if (i < all.cur) upTo = false;
      } else if (state === 'changed') {
        c = r.count();
        t.total += c.n;
        t.marks += c.marks;
        if (i < all.cur) t.before += c.n;
      }
    });
    if (!known) t.total = -1;
    if (!upTo) t.before = -1;
    return t;
  }

  /* What the bar says. The page label says that all the pages are here. The
     count is the branch's (see tally()): on a page with changes, the number
     of the change that the page's own label names, counted from the first
     change of the first page. On a page with none, the number of the last
     change before it. A new page says "New": the arrows stop at it, and it
     has no change to number. What isn't known yet is "…". The comments are
     those of the page that is being read. */
  function paintAll() {
    if (!all.on) return;
    var s = all.secs[all.cur], r = s.remote, state = r ? r.state() : s.state;
    var t = tally(), of = t.total < 0 ? '…' : String(t.total), c, at, text, short;
    pagesLabel.textContent = 'All pages';
    aimPageLink(pageLinks[0], -1, all.cur);
    aimPageLink(pageLinks[1], 1, all.cur);
    paintMenus();

    if (state === 'new') {
      text = short = 'New';
    } else if (state === 'idle' || state === 'loading' || t.before < 0) {
      text = short = '…';
    } else {
      c = state === 'changed' ? r.count() : null;
      at = t.before + (c && c.n ? Math.min(c.at, c.n - 1) + 1 : 0);
      text = at + ' of ' + of;
      short = at + '/' + of;
    }
    mostMarks = Math.max(mostMarks, t.marks);
    paintCount(text, short, mostMarks, true);
    paintComments(r ? r.comments() : {
      state: cmtState, n: (cmtByFile && cmtByFile[s.page.file]) || 0, shown: -1, stale: 0, pull: !!pull
    }, commentsElsewhere(s));
  }
  if (DEBUG) api.all = function () { return { on: all.on, cur: all.cur }; };

  /* A page that the reader is being taken to, and that isn't there yet: the
     window goes to its place, and what was asked for is done when the page
     is there. A reader who scrolls in the meantime has somewhere else to be
     (see watchAll()). */
  function waitFor(s, then, forComments) {
    closeEvery();
    picked = -1;
    pending = { s: s, then: then, cmt: !!forComments };
    toSection(s);
    all.cur = s.i;
    paintAll();
    if (s.state === 'idle') loadSection(s);
    pump();
  }

  function waitOver(s) {
    var p = pending;
    if (!p || p.s !== s || s.state === 'loading') return;
    /* Its comments are still on their way. */
    if (p.cmt && s.remote && s.remote.comments().state === 'wait') return;
    pending = null;
    p.then();
  }

  /* The arrows for the changes. They go through the changes of the page
     that is being read, then on to the next page that has something to stop
     at, and round from the last page to the first. */
  function allStep(dir) {
    stepFrom(sectionAt(), dir, true);
  }

  function stepFrom(from, dir, inside) {
    var n = all.secs.length, s = all.secs[from], k;
    pending = null;
    picked = -1;
    all.cur = from;
    /* The page that is being read isn't there yet: its changes come first. */
    if (inside && (s.state === 'idle' || s.state === 'loading')) {
      waitFor(s, function () { stepFrom(from, dir, true); });
      return;
    }
    if (inside && s.remote && s.remote.state() === 'changed' && s.remote.step(dir)) {
      paintAll();
      return;
    }
    for (k = 1; k <= n; k++) {
      if (stopIn(all.secs[((from + dir * k) % n + n) % n], dir)) return;
    }
  }

  /* Stops at a page that the arrows have come to: on its first change, on
     its last when they came from below, or at the top of a new page. Returns
     false for a page that has nothing to stop at. */
  function stopIn(t, dir) {
    if (t.state === 'idle' || t.state === 'loading') {
      waitFor(t, function () {
        if (!stopIn(t, dir)) stepFrom(t.i, dir, false);
      });
      return true;
    }
    var state = t.remote ? t.remote.state() : '';
    if (state === 'changed') {
      if (!t.remote.enter(dir)) return false;
      all.cur = t.i;
      paintAll();
      return true;
    }
    if (state === 'new') {
      goToSection(t.i);
      return true;
    }
    return false;
  }

  /* The arrows for the comments, the same way: through the comments of the
     page that is being read, then on to the next page that has any. */
  function allStepComment(dir) {
    stepCommentFrom(sectionAt(), dir, true);
  }

  function stepCommentFrom(from, dir, inside) {
    var n = all.secs.length, s = all.secs[from], k, t;
    pending = null;
    picked = -1;
    all.cur = from;
    /* The page that is being read isn't there yet, or its comments aren't:
       they come first. */
    if (inside && (s.state === 'idle' || s.state === 'loading' || (s.remote && s.remote.comments().state === 'wait'))) {
      waitFor(s, function () { stepCommentFrom(from, dir, true); }, true);
      return;
    }
    if (inside && s.remote && s.remote.stepComment(dir)) {
      paintAll();
      return;
    }
    for (k = 1; k <= n; k++) {
      t = all.secs[((from + dir * k) % n + n) % n];
      if (!(cmtByFile && cmtByFile[t.page.file]) && !(t.remote && t.remote.comments().n)) continue;
      if (commentIn(t, dir)) return;
    }
  }

  function commentIn(t, dir) {
    if (t.state === 'idle' || t.state === 'loading' || (t.remote && t.remote.comments().state === 'wait')) {
      waitFor(t, function () {
        if (!commentIn(t, dir)) stepCommentFrom(t.i, dir, false);
      }, true);
      return true;
    }
    /* The card of the page that the arrows leave. */
    closeEvery();
    if (!t.remote || !t.remote.enterComment(dir)) return false;
    /* A comment with no place on its page moves nothing, and its card is at
       the bar. The reader is taken to the page that it is about. */
    if (sectionAt() !== t.i) {
      toSection(t);
      picked = t.i;
    }
    all.cur = t.i;
    paintAll();
    return true;
  }

  /* A change of mode changes every page. The page that is being read keeps
     its place the way it does on its own (see show()). The others only
     change, and the ones above pay back what they grew (see resize()). */
  function allMode(next) {
    all.cur = sectionAt();
    var cur = all.secs[all.cur];
    try { sessionStorage.setItem(MODE_KEY, next); } catch (e) { /* nothing to do */ }
    if (cur.host) setMode(next, false);
    else if (cur.remote) cur.remote.mode(next, true);
    all.secs.forEach(function (s) {
      if (s === cur || !s.remote) return;
      resize(s, function () {
        s.remote.mode(next, false);
        if (s.frame) setHeight(s);
      });
    });
    paintAll();
  }

  /* "Hide unchanged" for every page. The page that is being read keeps its
     place, as it does through a change of mode. */
  function allFold(on) {
    all.cur = sectionAt();
    var cur = all.secs[all.cur];
    /* Every page is about to get shorter, the ones after the reader too. */
    roomBefore(on);
    if (cur.host) setFold(on, true);
    else if (cur.remote) cur.remote.fold(on, true);
    all.secs.forEach(function (s) {
      if (s === cur || !s.remote) return;
      resize(s, function () {
        s.remote.fold(on, false);
        if (s.frame) setHeight(s);
      });
    });
    trimRoom();
    /* This page's own switch, when another page is the one being read. */
    fold.on = on;
    if (fold.btn) fold.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    paintAll();
  }

  /* A page with no changes, or a new one, has a bar that says so and has no
     arrows or modes. The other pages need them, so the bar gets them while
     they are on this page, and loses them again afterwards. */
  function needControls() {
    if (countSlot) return;
    plain = { text: countEl.textContent, title: countEl.title, link: barMain.querySelector('.sdiff-live') };
    if (plain.link) plain.link.remove();
    countEl.removeAttribute('title');
    showControls();
    /* The comments' part stays last. */
    if (cmtPart) barMain.appendChild(cmtPart);
    paintModes();
    fit();
  }

  function dropControls() {
    if (!plain) return;
    var parts = barMain.querySelectorAll(':scope > .sdiff-nav, :scope > .sdiff-key, :scope > .sdiff-modes, :scope > .sdiff-folds'), i;
    /* "Side by side" goes back to where it is on a bar with no modes. */
    if (sideBtn && plain.link) barMain.insertBefore(sideBtn, cmtPart);
    for (i = 0; i < parts.length; i++) parts[i].remove();
    countSlot = countLong = countShort = null;
    navButtons = [];
    modeButtons = {};
    fold.btn = null;
    reserved = 0;
    bar.classList.add('sdiff-bar-quiet');
    countEl.textContent = plain.text;
    if (plain.title) countEl.title = plain.title;
    if (plain.link) barMain.insertBefore(plain.link, sideBtn && sideBtn.parentNode === barMain ? sideBtn : cmtPart);
    plain = null;
    fit();
  }

  function remember(key, value) {
    try { sessionStorage.setItem(key, value); } catch (e) { /* the choice lasts for this page, then */ }
  }

  function watchAll() {
    if (watching) return;
    watching = true;
    var ticking = false;
    function tick() {
      ticking = false;
      if (!all.on) return;
      var k = sectionAt();
      if (k !== all.cur) {
        all.cur = k;
        paintAll();
      }
      pump();
    }
    function soon() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(tick);
    }
    window.addEventListener('scroll', function () {
      /* The reader's own scroll: they are where the window is, whatever
         page they were taken to before. */
      if (performance.now() - movedAt > 250) {
        picked = -1;
        pending = null;
        owed.to = null;
      }
      soon();
    }, { passive: true });
    window.addEventListener('resize', soon);
    document.addEventListener('click', function (ev) {
      if (all.on) awayFrom(null, ev.target);
    });
    document.addEventListener('keydown', function (ev) {
      if (all.on && ev.key === 'Escape') closeEvery();
    });
  }

  /* Puts the other pages on this one. This page's article stays where it is
     in the window. */
  function openAll() {
    if (all.on || !canAll()) return;
    /* "Side by side" is one page at a time. */
    if (side.on) closeSide();
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    var onComment = cmtShown >= 0 && Math.abs(view.y() - cmtY) < 3;
    var root = document.documentElement, was;
    if (!all.secs) buildAll();
    closeCard();
    if (tip) tip.hidden = true;

    anchor(false);
    was = liveRoot.getBoundingClientRect().top;
    all.before.hidden = all.after.hidden = false;
    root.classList.add('sdiff-all-on');
    all.on = true;
    /* Pages that were loaded the last time the view was on, or while it
       was off. */
    all.secs.forEach(function (s) {
      if (!s.frame || s.state !== 'ready') return;
      s.remote.mode(mode, false);
      s.remote.fold(fold.on, false);
      setHeight(s);
      s.remote.recount();
    });
    if (fitBox) fitBox();
    moveBy(liveRoot.getBoundingClientRect().top - was);
    anchor(true);

    /* From here on this page's places are counted from its article. */
    view = hostView;
    trail = null;
    if (there) jump.y = view.y();
    else jump.index = -1;
    cmtY = onComment ? view.y() : -1;
    all.cur = pageAt;
    paintAllButton();
    remember(VIEW_KEY, 'all');
    needControls();
    watchAll();
    paintAll();
    pump();
  }

  /* Back to one page. That is this page when the reader is on it, and it
     stays where it is in the window. A reader who is on another page goes to
     that page (see leaveTo()). */
  function closeAll() {
    if (!all.on) return;
    var s = all.secs[sectionAt()];
    if (!s.host) {
      leaveTo(s);
      return;
    }
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    var onComment = cmtShown >= 0 && Math.abs(view.y() - cmtY) < 3;
    var root = document.documentElement, was;
    pending = null;
    closeEvery();

    anchor(false);
    was = liveRoot.getBoundingClientRect().top;
    all.before.hidden = all.after.hidden = true;
    root.classList.remove('sdiff-all-on');
    all.on = false;
    picked = -1;
    paintMenus();
    if (fitBox) fitBox();
    moveBy(liveRoot.getBoundingClientRect().top - was);
    anchor(true);

    view = pageView;
    trail = null;
    if (there) jump.y = view.y();
    else jump.index = -1;
    cmtY = onComment ? view.y() : -1;
    paintAllButton();
    remember(VIEW_KEY, 'one');
    /* The bar speaks for this page again. */
    pagesLabel.textContent = 'Page ' + (pageAt + 1) + ' of ' + pages.length;
    aimPageLink(pageLinks[0], -1, pageAt);
    aimPageLink(pageLinks[1], 1, pageAt);
    dropControls();
    refreshCount();
    refreshComments();
  }

  /* The button was pressed off while another page was being read: that
     page is opened, and it lands on the block that the reader was on, as
     high in the window (see `arrive`). */
  function leaveTo(s) {
    var rec = { path: dirPath(s.page.url), at: Date.now() }, where = s.state === 'ready' && s.remote ? s.remote.place() : null;
    if (where) {
      rec.block = where.block;
      rec.top = where.top;
      rec.shown = where.shown;
      rec.stop = where.stop;
    }
    remember(VIEW_KEY, 'one');
    remember(ARRIVE_KEY, JSON.stringify(rec));
    location.assign(addressOf(s.page));
  }

  /* When the window goes away with the view on, where the reader was is
     kept: which page, which block of it, and how high in the window. A
     reloaded page goes back there (see startAll()). */
  function keepAllPlace() {
    try {
      var s = all.secs[sectionAt()], where = s.state === 'ready' && s.remote ? s.remote.place() : null;
      var rec = { host: location.pathname, page: s.i, at: Date.now() };
      if (where) {
        rec.block = where.block;
        rec.top = where.top;
        rec.shown = where.shown;
        rec.stop = where.stop;
      }
      sessionStorage.setItem(ALL_KEY, JSON.stringify(rec));
    } catch (e) { /* the page then opens on its first change */ }
  }

  /* A page that opens with the view on. A reloaded page goes back to where
     it was (see keepAllPlace()). Any other opens on its first change, as it
     does on its own. */
  function startAll() {
    var rec = null, s;
    try { rec = JSON.parse(sessionStorage.getItem(ALL_KEY)); } catch (e) { rec = null; }
    if (!revisit || !rec || rec.host !== location.pathname) rec = null;
    openAll();
    s = rec && all.secs[rec.page];
    if (s && s.host) {
      arriveAt(rec, firstChange);
    } else if (s) {
      waitFor(s, function () {
        var at = window.pageYOffset;
        if (s.state !== 'ready' || !s.remote.go(rec)) return;
        at = window.pageYOffset;
        /* Once more when the page has had time to finish, unless the reader has moved. */
        setTimeout(function () {
          if (all.on && Math.abs(window.pageYOffset - at) < 3) s.remote.go(rec);
        }, 1500);
      });
    } else {
      firstChange();
    }
  }

  function firstChange() {
    if (api.state === 'changed' && jump.index < 0) enter(1);
    if (all.on) paintAll();
  }

  /* ------------------------------------------------------- side by side --
     "Side by side", the fourth of the bar's modes, shows the page twice,
     next to each other: as it is on the live site, and as this branch builds
     it. Each is the whole page in a frame of its own, with its header and
     its menus, so a change of look shows too, which no mark can show. On a
     page with nothing marked, the bar has the button on its own.

     A frame is laid out as wide as a desktop window and drawn smaller, to
     fit half of this window. It holds the page as its site serves it: this
     script fetches the page, takes out the scripts that a frame must not run
     (see strip()), and writes it into the frame. Each frame runs this
     script, which marks what its side has and the other hasn't: in the
     branch's page what the branch adds, and in the live page what the
     branch removes. For that the script works the other way round in the
     live page (see MIRROR).

     The two frames scroll together, and a text that both pages have is at
     the same height in both. For that, the blocks that are the same on both
     sides are paired, and between two pairs each side moves in proportion
     (see follow()). The side that the reader scrolls leads the other.

     The bar's arrows go through the changes that this page counts, so the
     label reads as it does on the page. Going in and out keeps the reader on
     the block they were on. The choice lasts for the tab, as the mode does.

     One page at a time: with all the pages on one, the button goes to the
     page that is being read. */

  var SIDE_KEY = 'sdiff-side';
  /* How wide a frame's page is laid out: a window in which the site shows
     its menus on both sides of the article. */
  var SIDE_WIDE = 1300;
  var wantSide = false;
  if (!EMBED) {
    try { wantSide = sessionStorage.getItem(SIDE_KEY) === 'on'; } catch (e) { wantSide = false; }
  }

  /* There is a live page to put beside this one. */
  function canSide() {
    return !EMBED && typeof liveHtml === 'string';
  }

  /* One button, in the group of the modes or, on a bar with no modes, after
     the link to the live page. Among the modes it is one of them, and
     another mode leaves it. On its own it goes on and off. */
  function sideButton() {
    if (sideBtn) return sideBtn;
    sideBtn = button('sdiff-mode sdiff-side-btn', 'Side by side');
    sideBtn.title = 'Show the live page and this branch’s page next to each other';
    sideBtn.setAttribute('aria-pressed', 'false');
    sideBtn.addEventListener('click', function () {
      if (!side.on) openSide();
      else if (!sideBtn.closest('.sdiff-modes')) closeSide();
    });
    return sideBtn;
  }

  function buildSide() {
    side.el = make('div', 'sdiff-ui sdiff-side');
    side.el.hidden = true;
    side.panes = {};
    [['old', 'Before', 'Live site'], ['new', 'After', 'This branch']].forEach(function (d) {
      var p = { which: d[0], state: 'idle', remote: null, frame: null, loaded: false, scale: 1 };
      p.el = make('section', 'sdiff-side-pane sdiff-side-' + d[0]);
      p.el.setAttribute('aria-label', d[1] + ': ' + d[2].toLowerCase());
      var head = make('div', 'sdiff-side-head'), name = make('strong'), what = make('span');
      name.textContent = d[1];
      what.textContent = d[2];
      head.appendChild(name);
      head.appendChild(what);
      p.box = make('div', 'sdiff-side-box');
      p.el.appendChild(head);
      p.el.appendChild(p.box);
      side.el.appendChild(p.el);
      side.panes[d[0]] = p;
    });
    side.panes.old.path = dirPath(OLD_URL);
    side.panes['new'].path = dirPath(here);
    document.body.appendChild(side.el);
    window.addEventListener('resize', function () {
      if (!side.on) return;
      sizeSide();
      followSoon();
    });
  }

  /* A frame is as wide as the page is laid out, and as tall as its half of
     the window is when it is drawn that much smaller. */
  function sizeSide() {
    ['old', 'new'].forEach(function (k) {
      var p = side.panes[k];
      if (!p.frame) return;
      var w = p.box.clientWidth, h = p.box.clientHeight, wide = Math.max(SIDE_WIDE, w);
      p.scale = w / wide;
      p.frame.style.width = wide + 'px';
      p.frame.style.height = Math.ceil(h / p.scale) + 'px';
      p.frame.style.transform = p.scale === 1 ? '' : 'scale(' + p.scale + ')';
    });
    side.spots = null;
  }

  /* Makes a fetched page ready for its frame. The live page has no staging
     diff, so it gets this page's: the style sheet, and the script at the
     place where a staging page has it, right after <main>, where it copies
     the article before another script has touched it. */
  function prepareSide(doc, url, which) {
    strip(doc, url);
    var html = doc.documentElement;
    html.classList.add('sdiff-side-frame');
    if (which !== 'old') return;
    html.classList.add('sdiff-mirror');
    var main = doc.querySelector('main'), sheet = document.querySelector('link[rel~="stylesheet"][href*="staging-diff.css"]');
    if (!main || !script || !script.src) return;
    if (sheet) {
      var link = doc.createElement('link');
      link.setAttribute('rel', 'stylesheet');
      link.setAttribute('href', sheet.href);
      doc.head.appendChild(link);
    }
    var tag = doc.createElement('script');
    tag.setAttribute('src', script.src);
    main.parentNode.insertBefore(tag, main.nextSibling);
  }

  function writePane(p, doc, url) {
    var f = make('iframe', 'sdiff-side-view');
    f.title = p.which === 'old' ? 'This page on the live site' : 'This page as this branch builds it';
    p.frame = f;
    p.box.appendChild(f);
    sizeSide();
    var win = f.contentWindow, d = win.document;
    d.open();
    /* The frame's page gets its own address, for its scripts that read it. */
    try { win.history.replaceState(null, '', url); } catch (e) { /* it has this page's, then */ }
    watchPane(p);
    d.write('<!doctype html>' + doc.documentElement.outerHTML);
    d.close();
  }

  /* The frame that the reader's hand is on leads: the other one follows it
     (see follow()). */
  function watchPane(p) {
    var win = p.frame.contentWindow, d = win.document;
    function lead() { side.lead = p.which; }
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (type) {
      d.addEventListener(type, lead, { capture: true, passive: true });
    });
    p.frame.addEventListener('mouseenter', lead);
    ['change', 'toggle'].forEach(function (type) {
      d.addEventListener(type, function (ev) { pickedIn(p, ev.target); }, true);
    });
    win.addEventListener('scroll', function () {
      if (side.on && side.lead === p.which) follow(p);
    }, { passive: true });
    d.addEventListener('DOMContentLoaded', function () {
      p.loaded = true;
      side.pairs = side.spots = null;
      /* A picture that arrives, a tab, a diagram that is drawn: the page is
         taller or shorter, and its blocks are somewhere else. */
      if (win.ResizeObserver) {
        new win.ResizeObserver(function () {
          side.spots = null;
          followSoon();
        }).observe(d.documentElement);
      }
      landSide();
      followSoon();
      showSide();
    });
  }

  function loadPanes() {
    var N = side.panes['new'], O = side.panes.old, url = location.pathname + location.search, doc;
    if (N.state === 'idle') {
      N.state = 'loading';
      fetch(url, { credentials: 'same-origin' }).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      }).then(function (html) {
        var d = new DOMParser().parseFromString(html, 'text/html');
        prepareSide(d, new URL(url, location.href).href, 'new');
        writePane(N, d, url);
      }).catch(function () {
        paneFailed(N);
      });
    }
    if (O.state === 'idle') {
      O.state = 'loading';
      try {
        doc = new DOMParser().parseFromString(liveHtml, 'text/html');
        prepareSide(doc, new URL(OLD_URL, location.href).href, 'old');
        writePane(O, doc, OLD_URL);
      } catch (e) {
        paneFailed(O);
      }
    }
  }

  function paneFailed(p) {
    p.state = 'failed';
    if (p.frame) p.frame.remove();
    p.frame = null;
    var note = make('p', 'sdiff-side-note');
    note.textContent = 'This page didn’t load.';
    p.box.appendChild(note);
    showSide();
  }

  /* What this page gives the script of a frame of "Side by side" (see
     EMBED). The frame scrolls itself, so it has no `view` from here. */
  function forPane(p) {
    return {
      path: p.path,
      side: p.which,
      mode: 'side',
      view: null,
      roots: { live: OLD_ROOT, staging: NEW_ROOT },
      fit: function () {},
      part: function () { return cmtPart; },
      /* What the frame's page says about its changes or comments is
         different now, and so may be what it marks. */
      changed: function () {
        side.pairs = side.spots = null;
        if (!side.on) return;
        followSoon();
        paintSide();
      },
      /* The page has been compared, and `r` is its `remote`. */
      ready: function (r) {
        p.remote = r;
        p.state = 'ready';
        side.pairs = side.spots = null;
        r.fold(fold.on, false);
        matchFolds();
        landSide();
        followSoon();
        showSide();
        paintSide();
      },
      /* A press in a frame doesn't reach this document: the list of pages
         closes as it does for a press on the page. */
      away: function () {
        if (listEl && !listEl.hidden) toggleList(false);
      },
      escape: function () {},
      open: openFromPane,
      picked: function (box, key) { samePick(p, box, key); },
      /* "Hide unchanged" (see "the two frames, folded"): whether it is on,
         the frame has worked out again what it folds away, and the reader
         has brought a stretch back in the frame. */
      folded: function () { return fold.on; },
      folds: matchSoon,
      opened: function (els) { sameOpen(p, els); }
    };
  }

  /* A tab that the reader picks on one side, or a section that they open or
     close there: the other side does the same, so the two still show the
     same part of the page. The set of tabs is found by its number among the
     sets that both sides have. */
  var PICK_SEL = { details: 'details', code: '.codetabs', tabs: '.generic-tabs' };
  function pickable(p, kind) {
    var root = pickRoot(p.frame.contentDocument);
    if (!root) return [];
    return Array.prototype.filter.call(root.querySelectorAll(PICK_SEL[kind]), function (el) {
      return !el.closest('.sdiff-added,.sdiff-ghost');
    });
  }

  function pickedIn(p, el) {
    var box, key;
    if (!el || !el.closest) return;
    if (el.localName === 'details') {
      box = el;
    } else if (el.matches('select.lang-selector') && (box = el.closest('.codetabs'))) {
      key = el.value;
    } else if ((box = el.closest('.generic-tabs'))) {
      if (el.classList.contains('tab-radio') && el.checked) key = Array.prototype.indexOf.call(box.querySelectorAll('.tab-radio'), el);
      else if (el.classList.contains('content-selector')) key = el.selectedIndex;
      else return;
    } else {
      return;
    }
    samePick(p, box, key);
  }

  function samePick(p, box, key) {
    var o = side.panes[p.which === 'old' ? 'new' : 'old'];
    if (!side.on || !o.frame || !o.loaded) return;
    var kind = box.localName === 'details' ? 'details' : box.classList.contains('codetabs') ? 'code' : 'tabs';
    var a = pickable(p, kind), b = pickable(o, kind), t = b[a.indexOf(box)], el;
    if (!t || a.length !== b.length) return;
    if (kind === 'details') {
      if (t.open !== box.open) t.open = box.open;
    } else if (kind === 'code') {
      el = t.querySelector('select.lang-selector');
      if (el && el.value !== key && Array.prototype.some.call(el.options, function (x) { return x.value === key; })) {
        el.value = key;
        el.dispatchEvent(new o.frame.contentWindow.Event('change', { bubbles: true }));
      }
    } else {
      el = t.querySelectorAll('.tab-radio')[key];
      if (el && !el.checked) {
        if (t.genericTabs) t.genericTabs.switchToTab(Number(key));
        else el.click();
      }
    }
    side.spots = null;
    followSoon();
  }

  /* A link that was pressed in a frame opens in the window. A link of the
     live page leads to the same page of this branch's site, so the reader
     stays on the branch, side by side. A link to another site opens in a
     tab of its own. */
  function openFromPane(href) {
    var u;
    try { u = new URL(href, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) {
      window.open(u.href, '_blank', 'noopener');
      return;
    }
    if (u.pathname.indexOf(OLD_ROOT) === 0) u.pathname = NEW_ROOT + u.pathname.slice(OLD_ROOT.length);
    if (!u.search) u.search = location.search;
    location.assign(u.href);
  }

  /* Where the arrows put a change in a frame's window, as they do in this
     one (see ownLead()). */
  function leadIn(win) {
    var header = win.document.querySelector('body > header'), under = 0;
    if (header && win.getComputedStyle(header).position !== 'static') under = Math.max(0, header.getBoundingClientRect().bottom);
    return Math.max(under + 32, win.innerHeight * 0.22);
  }

  /* The blocks of a frame's article that hold text and no other block, each
     with the text that both sides have: its own text, less what the frame's
     script has marked in it as this side's alone. A paragraph in which the
     branch changed a few words is then the same on both sides. A block that
     only one side has is left out, and so is a text that the article has
     more than once, which can't tell where it is. */
  var PAIR_SEL = 'h1,h2,h3,h4,h5,h6,p,li,pre,td,th,dt,dd,summary,figcaption';
  var ONE_SIDE = '.sdiff-ins,.sdiff-del,.sdiff-ghost,.sdiff-ghost-inline,.sdiff-ui';
  function sharedText(el) {
    if (!el.querySelector('.sdiff-m,.sdiff-ui')) return collapse(el.textContent);
    var walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT), text = '', n;
    while ((n = walker.nextNode())) {
      if (!n.parentElement.closest(ONE_SIDE)) text += n.nodeValue;
    }
    text = collapse(text);
    /* What is left of a paragraph that was mostly rewritten says too little. */
    return text.length < 12 ? '' : text;
  }

  function leaves(p) {
    var root = pickRoot(p.frame.contentDocument), out = [], seen = Object.create(null), els, i, el, key;
    if (!root) return out;
    els = root.querySelectorAll(PAIR_SEL);
    for (i = 0; i < els.length; i++) {
      el = els[i];
      if (el.querySelector(PAIR_SEL) || el.closest('.sdiff-added,.sdiff-changed,' + ONE_SIDE)) continue;
      key = sharedText(el);
      if (key.length < 2) continue;
      out.push({ el: el, key: key });
      seen[key] = (seen[key] || 0) + 1;
    }
    return out.filter(function (x) { return seen[x.key] === 1; });
  }

  /* The longest run of `list` whose `j` goes up: text that the branch moved
     is on both sides, and is no guide to where the rest is. */
  function rising(list) {
    var tails = [], prev = [], i, lo, hi, mid, k, out = [];
    for (i = 0; i < list.length; i++) {
      lo = 0;
      hi = tails.length;
      while (lo < hi) {
        mid = (lo + hi) >> 1;
        if (list[tails[mid]].j < list[i].j) lo = mid + 1;
        else hi = mid;
      }
      prev[i] = lo ? tails[lo - 1] : -1;
      tails[lo] = i;
    }
    for (k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) out.push(list[k]);
    return out.reverse();
  }

  /* The blocks that are the same on both sides, in the order of the page. */
  function pairs() {
    if (side.pairs) return side.pairs;
    var a = leaves(side.panes['new']), b = leaves(side.panes.old), at = Object.create(null), list = [];
    b.forEach(function (x, j) { at[x.key] = j; });
    a.forEach(function (x) {
      var j = at[x.key];
      if (j !== undefined) list.push({ n: x.el, o: b[j].el, j: j });
    });
    side.pairs = rising(list);
    side.spots = null;
    return side.pairs;
  }

  /* How far down its page each pair is on each side, with the two pages'
     tops and ends: the places where the two sides are known to match. Both
     lists go up. `line` is the place in a frame's window that is matched. */
  function spots() {
    if (side.spots) return side.spots;
    var N = side.panes['new'], O = side.panes.old;
    if (!N.frame || !O.frame || !N.loaded || !O.loaded) return null;
    var nw = N.frame.contentWindow, ow = O.frame.contentWindow, ny = nw.pageYOffset, oy = ow.pageYOffset;
    var out = { 'new': [0], old: [0], line: leadIn(nw) }, a = 0, b = 0;
    function add(x, y) {
      if (x <= a || y <= b) return;
      out['new'].push(x);
      out.old.push(y);
      a = x;
      b = y;
    }
    var nf = foldedIn(N), of = foldedIn(O);
    pairs().forEach(function (pr) {
      /* A row that is folded away has a box, and doesn't show. */
      if ((nf && pr.n.closest('.sdiff-folded')) || (of && pr.o.closest('.sdiff-folded'))) return;
      var r = pr.n.getClientRects()[0], s = pr.o.getClientRects()[0];
      if (r && s) add(r.top + ny, s.top + oy);
    });
    add(Math.max(a + 1, endOf(N)), Math.max(b + 1, endOf(O)));
    side.spots = out;
    return out;
  }

  /* The place on the page of `to` that matches the place `y` on the page of
     `from` ('old' or 'new'): at a pair, the pair. Between two pairs, as far
     between them. */
  function across(from, to, y) {
    var m = spots(), F = m[from], T = m[to], lo = 0, hi = F.length - 1, mid;
    while (hi - lo > 1) {
      mid = (lo + hi) >> 1;
      if (F[mid] <= y) lo = mid;
      else hi = mid;
    }
    if (hi === lo) return T[lo];
    return T[lo] + (y - F[lo]) / (F[hi] - F[lo]) * (T[hi] - T[lo]);
  }

  /* Scrolls the other frame to where `p` is. */
  function follow(p) {
    var o = side.panes[p.which === 'old' ? 'new' : 'old'], m = spots();
    if (!m || !p.frame || !o.frame) return;
    var y = Math.max(0, Math.round(across(p.which, o.which, p.frame.contentWindow.pageYOffset + m.line) - m.line));
    if (o.remote) o.remote.to(y);
    else o.frame.contentWindow.scrollTo({ top: y, behavior: 'instant' });
  }

  var followTimer = 0;
  function followSoon() {
    if (followTimer || !side.on) return;
    followTimer = requestAnimationFrame(function () {
      followTimer = 0;
      if (side.on && side.panes[side.lead].frame) follow(side.panes[side.lead]);
    });
  }

  /* ---- the two frames, folded ----
     "Hide unchanged" folds both frames, and the page under them. Each frame
     folds its own page by the one rule (see "hiding what didn't change"),
     and both have every change marked, the ones that only the other side
     shows too, so they mostly fold alike. Where they don't, the page around
     them makes them: a block that shows on one side shows on the other.
     - A review comment keeps a block of the branch's page. A table that the
       branch made a row longer is long enough to fold on one side only.
       The side that hides such a block is told to keep it (matchFolds()).
     - A stretch that the reader brings back on one side comes back on the
       other (sameOpen()). */

  function otherPane(p) {
    return side.panes[p.which === 'old' ? 'new' : 'old'];
  }

  /* Whether a frame's page shows folded now. */
  function foldedIn(p) {
    return !!p.frame && p.frame.contentDocument.documentElement.hasAttribute(FOLD_ATTR);
  }

  /* How long a frame's page is, without the room after it (see "room"). */
  function endOf(p) {
    var doc = p.frame.contentDocument, more = doc.querySelector('.sdiff-room');
    return doc.documentElement.scrollHeight - (more ? more.offsetHeight : 0);
  }

  /* Makes the two frames fold the same blocks. Keeping a block on one side
     can leave too little beside it to fold there, which shows more blocks,
     so the two are compared again: a few times at most, and what a side
     keeps only grows. */
  function matchFolds() {
    var N = side.panes['new'], O = side.panes.old, round, keepN, keepO;
    if (!side.on || !N.remote || !O.remote || !N.loaded || !O.loaded) return;
    function gather(pr) {
      var a = !!pr.n.closest('.sdiff-folded'), b = !!pr.o.closest('.sdiff-folded');
      if (a && !b) keepN.push(pr.n);
      else if (b && !a) keepO.push(pr.o);
    }
    for (round = 0; round < 4 && foldedIn(N) && foldedIn(O); round++) {
      keepN = [];
      keepO = [];
      pairs().forEach(gather);
      if (!keepN.length && !keepO.length) break;
      if (DEBUG) api.kept = [(api.kept ? api.kept[0] : 0) + keepN.length, (api.kept ? api.kept[1] : 0) + keepO.length];
      if (keepN.length) N.remote.keep(keepN);
      if (keepO.length) O.remote.keep(keepO);
    }
    side.spots = null;
    followSoon();
  }

  if (DEBUG) {
    api.sidePairs = function () {
      return side.on && side.panes['new'].loaded && side.panes.old.loaded ? pairs() : [];
    };
  }

  var matchTimer = 0;
  function matchSoon() {
    if (matchTimer || !side.on) return;
    matchTimer = requestAnimationFrame(function () {
      matchTimer = 0;
      matchFolds();
    });
  }

  /* The reader has brought a stretch back in the frame of `p`: `els` are
     its blocks. The other frame brings back the stretches that hold the
     same blocks. A stretch with no block that both sides are known to have
     (a picture, say) is found by the blocks around it: what the other side
     folds between those comes back. */
  function sameOpen(p, els) {
    var o = otherPane(p);
    if (!side.on || !o.remote || !o.loaded || !p.loaded) return;
    var mine = p.which === 'old' ? 'o' : 'n', theirs = p.which === 'old' ? 'n' : 'o';
    var first = els[0], last = els[els.length - 1], hit = [], before = null, after = null;
    pairs().forEach(function (pr) {
      var el = pr[mine];
      if (first.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) {
        before = pr[theirs];
      } else if (last.contains(el) || (last.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)) {
        hit.push(pr[theirs]);
      } else if (!after) {
        after = pr[theirs];
      }
    });
    if (hit.length) o.remote.show(hit);
    else o.remote.showBetween(before, after);
    side.spots = null;
    matchFolds();
  }

  /* The switch, side by side. The frame that the reader scrolls keeps its
     place, as the page does (see setFold()), and the other follows it. The
     page under the frames folds too, and is no longer where the reader left
     it (see closeSide()). */
  function sideFold(on) {
    var L = side.panes[side.lead], O = otherPane(L), N = side.panes['new'];
    var win = N.frame ? N.frame.contentWindow : null;
    var there = side.at >= 0 && !!win && Math.abs(win.pageYOffset - side.y) < 3;
    if (L.remote) L.remote.fold(on, true);
    if (O.remote) O.remote.fold(on, false);
    setFold(on, false);
    side.rec = null;
    side.spots = null;
    matchFolds();
    if (L.frame && L.loaded) follow(L);
    if (there) side.y = win.pageYOffset;
    else side.at = -1;
  }

  /* Scrolls a frame, and the other one with it. The frame leads from then
     on, until the reader scrolls the other. */
  function paneTo(p, y) {
    var win = p.frame.contentWindow, max = win.document.documentElement.scrollHeight - win.innerHeight;
    side.lead = p.which;
    win.scrollTo({ top: Math.max(0, Math.min(max, Math.round(y))), behavior: 'instant' });
    follow(p);
  }

  /* Puts the branch's frame on the block that the reader was on in the page,
     as far under the top of its window, once. */
  function landSide() {
    var N = side.panes['new'];
    if (!side.on || side.landed || !N.remote || !N.loaded) return;
    side.landed = true;
    side.lead = 'new';
    if (side.rec) N.remote.go(side.rec);
    side.y = N.frame.contentWindow.pageYOffset;
    follow(N);
  }

  /* The frames show once they are where the reader was, so the reader
     doesn't see them arrive at the top and jump. Not later than a few
     seconds. */
  var showTimer = 0;
  function showSide() {
    if (!side.on) return;
    var N = side.panes['new'], O = side.panes.old;
    var there = (side.landed || N.state === 'failed') && (O.loaded || O.state === 'failed');
    if (there) {
      clearTimeout(showTimer);
      showTimer = 0;
      side.el.classList.add('sdiff-side-shown');
    } else if (!showTimer) {
      showTimer = setTimeout(function () {
        showTimer = 0;
        if (side.on) side.el.classList.add('sdiff-side-shown');
      }, 6000);
    }
  }

  /* The comments are those of the branch's frame, which shows them where
     the page does. */
  function paintSide() {
    var r = side.on && side.panes['new'].remote;
    if (r && cmtPart) paintComments(r.comments(), false);
  }

  function openSide() {
    if (side.on || !canSide()) return;
    if (all.on) {
      /* One page at a time: the page that is being read. Another page than
         this one opens, side by side (see leaveTo()). */
      var s = all.secs[sectionAt()];
      remember(SIDE_KEY, 'on');
      closeAll();
      if (!s.host) return;
    }
    var there = jump.index >= 0 && Math.abs(view.y() - jump.y) < 3;
    side.rec = placeNow();
    side.at = there ? jump.index : -1;
    side.y = -1;
    side.landed = false;
    if (!side.el) buildSide();
    closeCard();
    if (tip) tip.hidden = true;
    if (pinBar) pinBar(true);
    document.documentElement.classList.add('sdiff-side-on');
    side.el.classList.remove('sdiff-side-shown');
    side.el.hidden = false;
    side.on = true;
    remember(SIDE_KEY, 'on');
    paintModes();
    sizeSide();
    loadPanes();
    /* Frames that were up before: the switch may have been pressed since. */
    ['old', 'new'].forEach(function (k) {
      if (side.panes[k].remote) side.panes[k].remote.fold(fold.on, false);
    });
    matchFolds();
    landSide();
    showSide();
    paintSide();
    if (api.state === 'changed') refreshCount();
  }

  /* Back to the page, on the block that the reader was on in the branch's
     frame, as far under the top of the window. */
  function closeSide() {
    if (!side.on) return;
    var N = side.panes['new'], rec = N.remote && N.state === 'ready' && N.loaded ? N.remote.place() : null;
    var there = side.at >= 0 && N.frame && Math.abs(N.frame.contentWindow.pageYOffset - side.y) < 3;
    /* Whether the reader has moved in the frame: read while the frame still
       shows (see where the page gets its place back). */
    var folded = document.documentElement.hasAttribute(FOLD_ATTR);
    var was = folded && rec && side.rec ? N.remote.at(side.rec.block) : null;
    var still = was !== null && Math.abs(was - side.rec.top) < 2;
    if (N.remote) N.remote.close();
    side.on = false;
    side.el.hidden = true;
    document.documentElement.classList.remove('sdiff-side-on');
    if (pinBar) pinBar(false);
    remember(SIDE_KEY, 'off');
    paintModes();
    /* With "Hide unchanged" on:
       - The reader didn't move in the frame, and didn't press the switch
         there: the block that this page was on is as high in the frame as
         it landed. The page under the frames is where the reader left it,
         and stays there.
       - Else the page goes to the block that the reader was on in the
         frame. A stretch that the reader brought back there, and is in,
         comes back here too (see goPlace()). */
    if (rec && !still) {
      rec.stop = there ? side.at : -1;
      rec.shown = shown;
      anchor(false);
      goPlace(rec);
      anchor(true);
    }
    if (fitBox) fitBox();
    if (api.state === 'changed') refreshCount();
    refreshComments();
  }

  /* Where something that doesn't show would be: a change that only the
     other side has. The place right after what comes before it. */
  function gapAt(el) {
    var s, box;
    for (s = el.nextElementSibling; s; s = s.nextElementSibling) {
      box = extent(s);
      if (box) return box.top;
    }
    for (s = el.previousElementSibling; s; s = s.previousElementSibling) {
      box = extent(s);
      if (box) return box.bottom;
    }
    box = el.parentElement && extent(el.parentElement);
    return box ? box.top : null;
  }

  /* The arrows, side by side. They go through the changes that this page
     counts (see changes()), so the label reads as it does on the page. A
     change is found in the branch's frame by its marks: the frame's script
     has made the same marks, in the same order. A change that the branch's
     page shows nothing of, because the branch only removed something, is
     where it would be, and the live page beside it shows what went. */
  function sideStep(dir) {
    var N = side.panes['new'];
    if (api.state !== 'changed' || !N.remote || !N.loaded) return;
    var win = N.frame.contentWindow, root = pickRoot(win.document);
    var list = changes(), n = list.length, k = -1, i;
    if (!n || !root) return;
    var mine = liveRoot.querySelectorAll('.sdiff-m'), theirs = root.querySelectorAll('.sdiff-m');
    var number = new Map(), y = win.pageYOffset, line = leadIn(win);
    for (i = 0; i < mine.length; i++) number.set(mine[i], i);
    /* The same mark in the frame. With another number of marks there (a
       picture that only one of the two has checked yet), the nearest. */
    function inFrame(el) {
      var j = number.get(el);
      if (j === undefined) return null;
      if (theirs.length !== mine.length) j = Math.round(j * (theirs.length - 1) / Math.max(1, mine.length - 1));
      return theirs[j] || null;
    }
    var tops = list.map(function (c) {
      var top = Infinity, bottom = -Infinity, gap = null;
      c.seen = [];
      c.els.forEach(function (el) {
        var f = inFrame(el), box = f && extent(f);
        if (box) {
          c.seen.push(f);
          top = Math.min(top, box.top);
          bottom = Math.max(bottom, box.bottom);
        } else if (f && gap === null) {
          gap = gapAt(f);
        }
      });
      if (top === Infinity) top = bottom = gap === null ? Infinity : gap;
      c.span = [top + y, bottom + y];
      return top + y;
    });
    if (side.at >= 0 && side.at < n && Math.abs(y - side.y) < 3) {
      k = ((side.at + dir) % n + n) % n;
    } else if (dir > 0) {
      for (i = 0; i < n && k < 0; i++) if (tops[i] > y + line + 4) k = i;
      if (k < 0) k = 0;
    } else {
      for (i = n - 1; i >= 0 && k < 0; i--) if (tops[i] < y + line - 4) k = i;
      if (k < 0) k = n - 1;
    }
    if (tops[k] === Infinity) return;
    paneTo(N, tops[k] - line);
    side.at = k;
    side.y = win.pageYOffset;
    refreshCount(k, list);
    flashIn(win.document, list[k].seen);
    flashOld(list[k].span);
  }

  function flashIn(doc, els) {
    var old = doc.querySelectorAll('.sdiff-focus'), i;
    for (i = 0; i < old.length; i++) old[i].classList.remove('sdiff-focus');
    els.forEach(function (el) {
      el.classList.add('sdiff-focus');
      setTimeout(function () { el.classList.remove('sdiff-focus'); }, 1400);
    });
  }

  /* The same change in the live page: what that page marks at the place
     that matches `span`, a stretch of the branch's page. */
  function flashOld(span) {
    var O = side.panes.old, m = spots();
    if (!m || !O.frame || !O.loaded) return;
    var win = O.frame.contentWindow, root = pickRoot(win.document), y = win.pageYOffset;
    if (!root) return;
    var from = across('new', 'old', span[0]) - 24, to = across('new', 'old', span[1]) + 24;
    var marks = root.querySelectorAll('.sdiff-m'), hit = [], i, box;
    for (i = 0; i < marks.length; i++) {
      box = extent(marks[i]);
      if (box && box.bottom + y >= from && box.top + y <= to) hit.push(marks[i]);
    }
    flashIn(win.document, hit);
  }

  /* The comments' arrows, side by side: through the comments of the
     branch's frame, and round. */
  function sideComment(dir) {
    var N = side.panes['new'], r = N.remote;
    if (!r || !N.loaded) return;
    side.lead = 'new';
    if (!r.stepComment(dir)) r.enterComment(dir);
    side.at = -1;
    follow(N);
    paintSide();
  }
  if (DEBUG) {
    api.side = function () {
      return {
        on: side.on, at: side.at, lead: side.lead, landed: side.landed,
        pairs: side.pairs ? side.pairs.length : -1, spots: side.spots ? side.spots['new'].length : -1
      };
    };
  }

  /* --------------------------------------------------------------- start */

  var ready = new Promise(function (resolve) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { setTimeout(resolve, 0); });
    } else {
      setTimeout(resolve, 0);
    }
  });
  /* The bar waits for the list of pages, so that it doesn't start in one
     place and move when the list arrives. The list is a small file that was
     asked for first, so it is rarely the one to wait for, and the bar goes
     up without it after 400 ms. */
  var listSoon = Promise.race([pagesRequest, new Promise(function (resolve) { setTimeout(resolve, 400); })]);

  /* A bar with page buttons doesn't wait for the page to be ready. A reviewer
     who goes from page to page wants the buttons at once, and "ready" can be
     most of a second away, after every deferred script has run. Such a bar
     goes up as soon as two things are there. One is the site's footer, which
     the bar is placed against (see keepOffFooter()), and which comes after
     this script in the page. The other is the bar's font: with the stand-in
     font the label is another width, and the buttons would shift when the
     real one arrives. The bar says "Checking for changes" until the page is
     ready and the comparison has run. */
  var footerRead = new Promise(function (resolve) {
    function read() {
      return document.readyState !== 'loading' || !!document.querySelector('body > footer');
    }
    if (read()) { resolve(); return; }
    var watch = window.MutationObserver ? new MutationObserver(function () { if (read()) done(); }) : null;
    function done() {
      if (watch) watch.disconnect();
      document.removeEventListener('DOMContentLoaded', done);
      resolve();
    }
    if (watch) watch.observe(document.body, { childList: true });
    document.addEventListener('DOMContentLoaded', done);
  });
  var fontRead = Promise.race([
    ready,
    document.fonts && document.fonts.load ? document.fonts.load('500 14px "Space Grotesk"').catch(function () {}) : ready
  ]);

  function build() {
    if (bar) return;
    buildBar();
    pagesRequest.then(addPages);
  }

  function fail(err) {
    api.state = 'error';
    api.error = String(err && err.stack || err);
    if (bar) showMessage('Couldn\u2019t compare this page with the live site', true);
    if (window.console) console.warn('[staging-diff]', err);
  }

  /* Called once the first marks are on the page, and again if a changed
     image turns up afterwards. */
  function showChanges() {
    var first = api.state !== 'changed';
    if (first) {
      api.state = 'changed';
      showControls();
      /* What they say is about the branch's side of the comparison. */
      if (!MIRROR) {
        setUpTip();
        setUpSource();
      }
      watchWidth();
    }
    addNotes();
    markToc();
    setMode(mode, false);
    layFolds();
    if (!first) return;
    /* A page opens on its first change (see begin()). Not in a frame, where
       the page around it decides where the reader is. Not when the reader
       comes from another page's view to a block of this one (see `arrive`).
       And not when all the pages go on this one (see startAll()). */
    if (EMBED) refreshCount();
    else if (arrive) arriveAt(arrive, land);
    else if (!(wantAll && canAll())) begin();
  }

  function run(html) {
    var t0 = performance.now();
    if (html === null) {
      api.state = 'new';
      showMessage('New page. It isn\u2019t on the live site yet.', false);
      return;
    }
    liveHtml = html;
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var oldRoot = pickRoot(doc);
    if (!oldRoot || (oldRoot.localName === 'section') !== usesProse) {
      api.state = 'new';
      showMessage('This page has a different layout on the live site, so it can\u2019t be compared.', true);
      return;
    }
    clean(oldRoot);
    api.behind = liveChangeDate(doc);

    if (elKey(oldRoot) !== elKey(newRoot)) diffEl(oldRoot, newRoot);
    var t1 = performance.now();
    var liveText = DEBUG ? liveRoot.textContent : '';
    if (DEBUG) api.verify = verify(oldRoot);

    var applied = applyAll(function (n) {
      var live = toLive.get(n);
      return live && live.isConnected ? live : null;
    }, true);
    if (DEBUG) {
      /* The marks must leave the page's own text exactly as it was. */
      var copy = liveRoot.cloneNode(true), extra = copy.querySelectorAll('.sdiff-ghost,.sdiff-del,.sdiff-ui');
      for (var x = 0; x < extra.length; x++) extra[x].remove();
      api.verify.liveOk = copy.textContent === liveText;
      /* And nothing may land where HTML doesn't allow it. */
      var odd = liveRoot.querySelectorAll(':is(ul,ol,table,thead,tbody,tfoot,tr,dl,select) > :is(del,ins,span).sdiff-m');
      api.verify.misplaced = Array.prototype.map.call(odd, function (n) {
        return n.parentNode.localName + ' > ' + n.localName + '.' + n.className;
      });
    }
    api.timing = { copy: Math.round(copied - started), diff: Math.round(t1 - t0), apply: Math.round(performance.now() - t1) };
    api.edits = {
      removed: edits.removed.length, added: edits.added.length, inline: edits.inline.length,
      opaque: edits.opaque.length, notes: edits.notes.length
    };

    if (applied) showChanges();
    return checkImages().then(function (images) {
      api.edits.images = images;
      if (images) {
        showChanges();
      } else if (!applied) {
        api.state = 'same';
        api.count = 0;
        if (pageAt >= 0) {
          /* One of the branch's pages, so its file did change. */
          showMessage('No visible changes on this page', true);
          countEl.title = 'This branch changes the page\u2019s file, but not what the page shows. ' +
            'A change to the front matter, for one, doesn\u2019t show in the page.';
        } else {
          showMessage('No changes on this page', true);
        }
      }
    });
  }

  Promise.all([footerRead, fontRead, listSoon]).then(function () {
    if (hasPageButtons()) build();
  }).catch(function () { /* the bar then goes up when the page is ready */ });

  Promise.all([ready, listSoon]).then(function () {
    build();
    return request;
  }).then(run).catch(fail).then(function () {
    var opens = !EMBED && wantAll && canAll() && !arrive;
    if (arrive && api.state !== 'changed') {
      /* Nothing is marked on this page, so nothing else has put the reader
         on the block they came for. */
      arriveAt(arrive);
    } else if (back && api.state !== 'changed' && !opens) {
      /* Nothing is marked on this page, so nothing else has put it back. */
      window.scrollTo({ top: back.y, behavior: 'instant' });
    }
    api.done = true;
    document.documentElement.setAttribute('data-sdiff-state', api.state);
    if (allBtn) allBtn.disabled = false;
    if (EMBED) EMBED.ready(remote);
    else if (opens) startAll();
    else if (wantSide && canSide()) openSide();
    if (api.state !== 'error') setUpComments();
  });
})();
