/* =========================================================================
   Redis Agent Memory quickstart walkthrough
   Dependency-free. Animates the Python quickstart: each step's command types
   into a terminal, its output appears, and a caption explains the step. No
   Agent Memory service is called.

   The editor pane shows the real example files, which the shortcode passes in
   as JSON from local_examples/iris/agent-memory/quickstart/. The script
   splits them on their STEP_START/STEP_END markers, so a renamed step must be
   renamed here too.

   TODO: The terminal output is a sample, not a recorded run. Replace it with
   output from a real run of quickstart.py before publishing. In particular,
   confirm the store-health feature names, how event.role prints, the format
   of known.as_prompt(), and the pip install lines.
   ========================================================================= */
(function () {
  "use strict";
  if (window.AgentMemoryQuickstartWalkthrough) return;
  window.AgentMemoryQuickstartWalkthrough = true;

  var ABORT = { abort: true };
  var PACE = 1.6;   // stretches every pause and typing delay at 1x speed
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------ helpers */

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  // Splits an example file into display lines and the line range of each step.
  function parseExample(text) {
    var out = [], ranges = {}, open = null, removing = false;
    text.replace(/\r\n/g, "\n").split("\n").forEach(function (line) {
      var t = line.trim();
      if (/^#\s*EXAMPLE:/.test(t)) return;
      if (/^#\s*REMOVE_START/.test(t)) { removing = true; return; }
      if (/^#\s*REMOVE_END/.test(t)) { removing = false; return; }
      if (removing || /^#\s*HIDE_(START|END)/.test(t)) return;
      var m = /^#\s*STEP_START\s+(\S+)/.exec(t);
      if (m) { open = m[1]; ranges[open] = [out.length, out.length]; return; }
      if (/^#\s*STEP_END/.test(t)) { if (open) ranges[open][1] = out.length - 1; open = null; return; }
      out.push(line);
    });
    while (out.length && !out[0].trim()) { out.shift(); Object.keys(ranges).forEach(function (k) { ranges[k][0]--; ranges[k][1]--; }); }
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return { lines: out, ranges: ranges };
  }

  var PY = /(#.*$)|(f?"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(import|from|for|in|if|not|break|while|True|None|def|return)\b|\b(\d+)\b|\b([A-Za-z_]\w*)(?=\()/g;
  function hl(line, lang) {
    if (lang === "dotenv") {
      var e = /^([A-Z_]+)=(.*)$/.exec(line);
      return e ? '<span class="f">' + esc(e[1]) + '</span>=<span class="s">' + esc(e[2]) + "</span>" : esc(line);
    }
    PY.lastIndex = 0;
    var out = "", last = 0, m;
    while ((m = PY.exec(line))) {
      out += esc(line.slice(last, m.index));
      var cls = m[1] ? "c" : m[2] ? "s" : m[3] ? "k" : m[4] ? "n" : "f";
      out += '<span class="' + cls + '">' + esc(m[0]) + "</span>";
      last = PY.lastIndex;
      if (!m[0].length) PY.lastIndex++;
    }
    return out + esc(line.slice(last));
  }

  var ENV_LINES = [
    "IRIS_AGENT_MEMORY_URL='<data-plane-endpoint>'",
    "IRIS_AGENT_MEMORY_STORE_ID='<store-id>'",
    "IRIS_AGENT_MEMORY_API_KEY='<api-key>'",
  ];

  var SETTINGS_TABLE =
    '<table><thead><tr><th>Setting</th><th>Value</th></tr></thead><tbody>' +
    '<tr><td>Short-term TTL</td><td class="amqw-v">1 day</td></tr>' +
    '<tr><td>Long-term TTL</td><td class="amqw-v">365 days</td></tr>' +
    '<tr><td>Extraction cadence</td><td class="amqw-v">1 minute</td></tr>' +
    "</tbody></table>";

  /* ------------------------------------------------------------- widget */

  function boot(root) {
    var src = JSON.parse(root.querySelector("[data-amqw-src]").textContent);
    var QS = parseExample(src.quickstart);
    var DEL = parseExample(src["delete"]);

    root.insertAdjacentHTML("beforeend",
      '<div class="amqw-caption" aria-live="polite"></div>' +
      '<div class="amqw-stage">' +
        '<div class="amqw-pane"><div class="amqw-bar"><span class="amqw-dots"><i></i><i></i><i></i></span><span class="amqw-name" data-ed-name></span><span class="amqw-tag" data-ed-tag></span></div><div class="amqw-body" data-ed></div></div>' +
        '<div class="amqw-pane"><div class="amqw-bar"><span class="amqw-dots"><i></i><i></i><i></i></span><span class="amqw-name">bash</span><span class="amqw-tag">Sample output</span></div><div class="amqw-body" data-term-body><div class="amqw-term" data-term></div></div></div>' +
      "</div>" +
      '<div class="amqw-controls">' +
        '<button type="button" class="amqw-btn" data-prev>← Back</button>' +
        '<button type="button" class="amqw-btn amqw-btn-primary" data-play>Play</button>' +
        '<button type="button" class="amqw-btn" data-next>Next →</button>' +
        '<button type="button" class="amqw-btn" data-restart>Restart</button>' +
        '<span class="amqw-spacer"></span>' +
        '<label class="amqw-speed">Speed <select data-speed><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>' +
      "</div>" +
      '<nav class="amqw-chapters" aria-label="Walkthrough steps"><ol data-chapters></ol></nav>' +
      '<p class="amqw-note">The terminal output is a sample. Event IDs, feature names, and the wording of extracted memories differ on your service, and the wait for extraction is sped up.</p>');

    var q = function (sel) { return root.querySelector(sel); };
    var ed = q("[data-ed]"), term = q("[data-term]"), termBody = q("[data-term-body]");
    var S = { scene: 0, playing: false, speed: 1, token: 0 };
    var V;

    function reset() {
      V = { mode: "card", card: "", cardName: "", file: "", lang: "python", lines: [], typing: -1, focus: null, prompt: "$", term: [] };
    }

    function sleep(ms, tok) {
      return new Promise(function (res, rej) {
        var left = ms;
        (function tick() {
          if (tok !== S.token) return rej(ABORT);
          if (S.playing) left -= 40 * S.speed / PACE;
          if (left <= 0) return res();
          setTimeout(tick, 40);
        })();
      });
    }

    /* ---- rendering ---- */
    function renderEditor() {
      q("[data-ed-name]").textContent = V.mode === "card" ? V.cardName : V.file;
      q("[data-ed-tag]").textContent = V.mode === "card" ? "Console" : "Editor";
      if (V.mode === "card") { ed.innerHTML = '<div class="amqw-card">' + V.card + "</div>"; return; }
      var html = V.lines.map(function (t, i) {
        var on = V.focus && i >= V.focus[0] && i <= V.focus[1];
        var caret = i === V.typing ? '<span class="amqw-caret"></span>' : "";
        return '<div class="amqw-ln' + (on ? " is-on" : "") + '"><span class="amqw-no">' + (i + 1) + '</span><span class="amqw-tx">' + hl(t, V.lang) + caret + "</span></div>";
      }).join("");
      ed.innerHTML = '<div class="amqw-ed' + (V.focus ? " is-focusing" : "") + '">' + html + "</div>";
      var target = V.focus ? V.focus[0] : V.typing;
      var el = target >= 0 ? ed.querySelectorAll(".amqw-ln")[target] : null;
      if (!el) return;
      var below = el.offsetTop + el.offsetHeight > ed.scrollTop + ed.clientHeight;
      if (V.focus || below || el.offsetTop < ed.scrollTop) {
        ed.scrollTo({ top: Math.max(0, el.offsetTop - 40), behavior: reduced ? "auto" : "smooth" });
      }
    }
    function renderTerm(busy) {
      var n = V.term.length;
      var html = V.term.map(function (r, i) {
        var caret = busy && i === n - 1 ? '<span class="amqw-caret"></span>' : "";
        if (r.t === "cmd") return '<div class="amqw-row"><span class="p">' + esc(r.prompt) + '</span> <span class="cmd">' + esc(r.text) + "</span>" + caret + "</div>";
        return '<div class="amqw-row ' + (r.cls || "") + '">' + (esc(r.text) || " ") + caret + "</div>";
      }).join("");
      if (!busy) html += '<div><span class="p">' + esc(V.prompt) + '</span> <span class="amqw-caret"></span></div>';
      term.innerHTML = html;
      termBody.scrollTop = termBody.scrollHeight;
    }

    /* ---- actions available to scenes ---- */
    function actions(instant, tok) {
      var wait = function (ms) { return instant ? Promise.resolve() : sleep(ms, tok); };
      return {
        instant: instant,
        wait: wait,
        card: function (name, html) { V.mode = "card"; V.cardName = name; V.card = html; renderEditor(); },
        open: async function (file, lang, lines, byChar) {
          V.mode = "code"; V.file = file; V.lang = lang; V.focus = null; V.lines = [];
          if (instant) { V.lines = lines.slice(); V.typing = -1; renderEditor(); return; }
          for (var i = 0; i < lines.length; i++) {
            var full = lines[i];
            V.lines.push(""); V.typing = i;
            if (byChar) {
              for (var c = 1; c <= full.length; c += 2) { V.lines[i] = full.slice(0, c); renderEditor(); await wait(32); }
            }
            V.lines[i] = full; renderEditor();
            await wait(full.trim() ? 120 : 50);
          }
          V.typing = -1; renderEditor();
        },
        focus: function (step) { V.focus = step ? QS.ranges[step] || null : null; renderEditor(); },
        cmd: async function (text, pause) {
          var row = { t: "cmd", prompt: V.prompt, text: "" };
          V.term.push(row);
          if (instant) { row.text = text; renderTerm(true); return; }
          for (var c = 1; c <= text.length; c++) { row.text = text.slice(0, c); renderTerm(true); await wait(text.length > 40 ? 26 : 40); }
          await wait(pause == null ? 450 : pause);
        },
        out: async function (lines, gap) {
          for (var i = 0; i < lines.length; i++) {
            var l = lines[i];
            V.term.push({ t: "out", text: Array.isArray(l) ? l[0] : l, cls: Array.isArray(l) ? l[1] : "" });
            renderTerm(true);
            await wait(gap == null ? 140 : gap);
          }
        },
        line: function (text, cls) { var r = { t: "out", text: text, cls: cls }; V.term.push(r); renderTerm(true); return r; },
        drop: function (r) { V.term.splice(V.term.indexOf(r), 1); renderTerm(true); },
        busy: function () { renderTerm(true); },
        done: function () { renderTerm(false); },
      };
    }

    /* ---- scenes ---- */
    var SCENES = [
      {
        title: "Create a Redis Agent Memory service",
        short: "Create a service",
        text: "In the Redis Cloud console, select <b>Agent Memory</b> under <b>Iris</b>, then create a service with <b>Customize settings</b>. Choose an eligible database and its <code>default</code> user, and set the memory configuration shown here. A one-minute extraction cadence lets you see results quickly.",
        run: async function (a) {
          a.card("Redis Cloud console", "<h4>New Agent Memory service</h4>" + SETTINGS_TABLE.replace("<table>", '<table class="amqw-reveal">'));
          a.done();
          await a.wait(3200);
          a.card("Redis Cloud console", "<h4>New Agent Memory service</h4>" + SETTINGS_TABLE +
            '<div class="amqw-warn amqw-reveal">Then select <b>Create</b>. On the service\'s <b>Configuration</b> tab, select <b>Create API key</b> and copy the key. The console shows the token only once.</div>');
          await a.wait(3400);
        },
      },
      {
        title: "Install the Python SDK",
        short: "Install",
        text: "Create a virtual environment and install the <code>redis-iris</code> package. The Python SDK requires Python 3.11 or later.",
        run: async function (a) {
          a.card("Requirements", '<h4>You need</h4><ol class="amqw-reveal"><li>Python 3.11 or later</li><li>The service you created, its Store ID, and an API key</li></ol>');
          await a.cmd("python -m venv .venv");
          a.done(); await a.wait(400);
          await a.cmd("source .venv/bin/activate", 250);
          V.prompt = "(.venv) $";
          a.done(); await a.wait(400);
          await a.cmd("python -m pip install 'redis-iris>=1.4.0'");
          await a.out([["Collecting redis-iris>=1.4.0", "d"], ["Installing collected packages: redis-iris", "d"], "Successfully installed redis-iris-1.4.0"], 380);
          a.done(); await a.wait(1200);
        },
      },
      {
        title: "Save the connection values",
        short: "Connection values",
        text: "On the service's <b>Configuration</b> tab, copy the <b>Store ID</b> and the URL from the <b>URL List</b>. Save them in <code>.env</code> with your API key. Use the base address, including <code>https://</code>, without the <code>/iris/data/v1/agent-memory/...</code> path. Then load the file into your shell.",
        run: async function (a) {
          await a.open(".env", "dotenv", ENV_LINES, true);
          await a.wait(700);
          await a.cmd("set -a; source .env; set +a");
          a.done(); await a.wait(1800);
        },
      },
      {
        title: "Run the quickstart program",
        short: "Run the program",
        text: "<code>quickstart.py</code> runs every step in order: connect, save a message, read it back, and recall what the service learned. Run it once. Each run saves the travel message to the session again.",
        run: async function (a) {
          await a.open("quickstart.py", "python", QS.lines, false);
          await a.wait(900);
          await a.cmd("python quickstart.py", 300);
          a.busy(); await a.wait(600);
        },
      },
      {
        title: "Connect and check the service health",
        short: "Check health",
        text: "<code>AgentMemory.from_env()</code> reads the connection values from your environment. The program checks the store's health: the overall status and each feature should be <code>HEALTHY</code>.",
        run: async function (a) {
          a.focus("agent-memory-connect"); await a.wait(1400);
          await a.out([["HEALTHY", "g"], "  session_memory: HEALTHY", "  long_term_memory: HEALTHY"], 260);
          a.busy(); await a.wait(2400);
        },
      },
      {
        title: "Save a conversation",
        short: "Save",
        text: "Session memory is the conversation transcript. Each message is an event, stored with the conversation's session ID and the sender's actor ID. Here the user shares their travel plans and food preferences.",
        run: async function (a) {
          a.focus("agent-memory-quickstart-save"); await a.wait(1600);
          await a.out(["Saved event evt_7c2e9a41b0d34f6c8e15a9d27f04b3c6"]);
          a.busy(); await a.wait(2600);
        },
      },
      {
        title: "Retrieve the conversation",
        short: "Retrieve",
        text: "The program reads the session back by its ID. Expect one <code>USER</code> event from <code>quickstart-user</code> with the travel message. Redis Agent Memory adds an event ID and timestamps, so your application can recover the conversation later from the session ID alone.",
        run: async function (a) {
          a.focus("agent-memory-quickstart-transcript"); await a.wait(1600);
          await a.out(["Owner: quickstart-user", "USER quickstart-user I am visiting Tokyo and Kyoto next month. I am vegetarian and prefer spicy food."], 300);
          a.busy(); await a.wait(3000);
        },
      },
      {
        title: "Recall an extracted preference",
        short: "Recall",
        text: "Redis Agent Memory processes session events in the background and creates long-term memories from them. The program searches every 10 seconds until a memory appears. Your application never wrote these memories: the service derived them from the message. The exact wording varies.",
        run: async function (a) {
          a.focus("agent-memory-quickstart-recall"); await a.wait(1400);
          if (!a.instant) {
            var r = a.line("", "d");
            for (var s = 10; s <= 70; s += 10) {
              r.text = "# waiting for extraction… " + Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") + " elapsed";
              a.busy(); await a.wait(650);
            }
            a.drop(r);
          }
          await a.out(["What we know:", "- User is vegetarian.", "- User prefers spicy food."], 340);
          a.done(); a.focus(null);
          await a.wait(3200);
        },
      },
      {
        title: "Clean up",
        short: "Clean up",
        text: "<code>quickstart_delete.py</code> deletes the quickstart session and every long-term memory owned by <code>quickstart-user</code>. Run it only against the store and owner you used for this quickstart. It prints nothing when it succeeds.",
        run: async function (a) {
          await a.open("quickstart_delete.py", "python", DEL.lines, false);
          await a.wait(700);
          await a.cmd("python quickstart_delete.py", 900);
          a.done(); await a.wait(2200);
        },
      },
      {
        title: "Next: use memory in your agent",
        short: "Next steps",
        text: "You saved a conversation, read it back, and recalled a preference the service extracted on its own. Next, use memory in every model call your agent makes.",
        run: async function (a) {
          a.card("Next steps", '<h4>Keep going</h4><ol class="amqw-reveal">' +
            '<li>Follow the <a href="' + esc(src.developerGuide) + '">developer guide</a> to use memory in an agent\'s request cycle.</li>' +
            "<li>Follow the steps on this page to copy the complete programs for Python, TypeScript, cURL, or the Iris CLI.</li></ol>");
          a.done();
          await a.wait(1000);
        },
      },
    ];

    /* ---- player ---- */
    var chapters = q("[data-chapters]");
    chapters.innerHTML = SCENES.map(function (s, i) {
      return '<li><button type="button" data-i="' + i + '"><b>' + (i + 1) + "</b> " + esc(s.short) + "</button></li>";
    }).join("");

    function setCaption(i) {
      var s = SCENES[i];
      q(".amqw-caption").innerHTML = '<div class="amqw-fade"><div class="amqw-count">Step ' + (i + 1) + " of " + SCENES.length + " · Python</div><h3>" + s.title + "</h3><p>" + s.text + "</p></div>";
      chapters.querySelectorAll("button").forEach(function (b, j) {
        b.classList.toggle("is-now", j === i);
        b.classList.toggle("is-done", j < i);
        if (j === i) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
      });
      q("[data-prev]").disabled = i === 0;
      q("[data-next]").disabled = i === SCENES.length - 1;
    }
    function syncPlay() {
      var atEnd = S.scene === SCENES.length - 1 && !S.playing;
      q("[data-play]").textContent = S.playing ? "Pause" : atEnd && S.finished ? "Replay" : "Play";
    }

    async function go(i) {
      var tok = ++S.token;
      S.scene = i; S.finished = false; reset(); syncPlay();
      try {
        for (var j = 0; j < i; j++) await SCENES[j].run(actions(true, tok));
        setCaption(i);
        await SCENES[i].run(actions(reduced || !S.playing, tok));
        if (i < SCENES.length - 1) {
          await sleep(reduced ? 0 : 2500, tok);
          while (!S.playing) await sleep(200, tok);
          if (tok === S.token) go(i + 1);
        } else {
          S.playing = false; S.finished = true; syncPlay();
        }
      } catch (e) { if (e !== ABORT) throw e; }
    }

    chapters.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) go(+b.dataset.i); });
    q("[data-prev]").addEventListener("click", function () { go(Math.max(0, S.scene - 1)); });
    q("[data-next]").addEventListener("click", function () { go(Math.min(SCENES.length - 1, S.scene + 1)); });
    q("[data-restart]").addEventListener("click", function () { S.playing = true; go(0); });
    q("[data-play]").addEventListener("click", function () {
      if (S.finished) { S.playing = true; go(0); return; }
      S.playing = !S.playing; syncPlay();
    });
    q("[data-speed]").addEventListener("change", function (e) { S.speed = +e.target.value; });
    root.addEventListener("keydown", function (e) {
      if (e.target.closest("select, a")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); q("[data-next]").click(); }
      if (e.key === "ArrowLeft") { e.preventDefault(); q("[data-prev]").click(); }
    });

    // Show the first step at rest, then start playing the first time the
    // walkthrough scrolls into view.
    go(0);
    if (!reduced && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (!entries.some(function (en) { return en.isIntersecting; })) return;
        io.disconnect();
        if (!S.playing && S.scene === 0 && !S.finished) { S.playing = true; go(0); }
      }, { threshold: 0.5 });
      io.observe(root);
    }
  }

  function start() { document.querySelectorAll("[data-amqw]").forEach(boot); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
