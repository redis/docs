/* =========================================================================
   Redis Ultra demo: choose and size a database
   Dependency-free. Everything runs in the browser; no database is created.

   Step 1 plays one turn of a support agent, whose lookups touch a cache, a
   primary database, and agent memory, and compares running those as
   separate systems with running them all on Redis Ultra. Step 2 applies the
   console's rule for choosing a type to a workload the reader picks: if the
   data can be rebuilt from another source, choose Redis; if it can't,
   choose Redis Terra. Step 3 sizes the database and shows how Redis Flex
   tiering splits the dataset between RAM and SSD.

   The separate systems in step 1 are generic, not any product, and the
   demo shows no latency or cost figures.

   What follows the Ultra console (and content/operate/ultra): the two types
   and their descriptions, eventual and strong consistency, replicas fixed
   at 1 and 2, the defaults (Redis 1 GiB in-memory, Redis Terra 10 GiB
   Flex at 20% RAM), the size limits (1 GiB to 10 GiB in-memory, 100 GiB
   Flex), and the performance tiers' RAM shares (Standard 10%, Enhanced
   20%, Extreme 40%). Prices are left out: the console's are estimates.
   Which type suits each sample workload is this demo's reading of the rule,
   not a console setting.

   Base styles come from context-retriever-demo.css; ultra-demo.css adds the
   pieces this demo needs.
   ========================================================================= */
(function () {
  "use strict";
  if (window.UltraDemo) return;   // loaded twice: the first copy already booted every widget

  /* ------------------------------------------------------------- constants */

  var TYPES = {
    redis: {
      name: "Redis",
      traits: ["Highest performance", "Asynchronous writes with eventual consistency"],
      consistency: "Eventual",
      replicas: 1,
      arch: "memory",
      sizeGib: 1,
      ramPercent: 100,
      create: "Create Redis"
    },
    terra: {
      name: "Redis Terra",
      traits: ["Durable Redis with zero data loss for acknowledged writes", "Synchronous writes with consistency for idempotent commands"],
      consistency: "Strong (for idempotent commands)",
      replicas: 2,
      arch: "tiered",
      sizeGib: 10,
      ramPercent: 20,
      create: "Create Redis Terra"
    }
  };

  var ARCH = {
    memory: { name: "In-memory", maxGib: 10 },
    tiered: { name: "Flex (tiered memory)", maxGib: 100 }
  };

  var TIERS = [
    { name: "Standard", percent: 10 },
    { name: "Enhanced", percent: 20 },
    { name: "Extreme", percent: 40 }
  ];

  // Stops on the size slider, in GiB. The console takes any size from 1 GiB up.
  var SIZES = [1, 2, 5, 10, 20, 25, 50, 75, 100];

  var WORKLOADS = [
    { id: "cache", label: "Cache in front of a slower database", rebuild: true,
      why: "Your database still has every value, so a miss reloads it from there." },
    { id: "session", label: "Session and token state", rebuild: true,
      why: "If a session is lost, the user signs in again and your app issues a new one." },
    { id: "tools", label: "Agent context from tools and APIs", rebuild: true,
      why: "The agent can call the tool or API again to get the result back." },
    { id: "counters", label: "Real-time counters and leaderboards", rebuild: false, depends: true,
      why: "If you can recount from an event log, choose Redis. If the counters are the only copy, choose Redis Terra." },
    { id: "queues", label: "Queues and streams between services", rebuild: false, depends: true,
      why: "If producers can resend lost work, choose Redis. If work in the queue can't be lost, choose Redis Terra." },
    { id: "memory", label: "Agent long-term memory", rebuild: false,
      why: "What the agent learned about a user exists only in its memory, so there's nothing to rebuild it from." },
    { id: "record", label: "System of record for your app", rebuild: false,
      why: "There's no other copy of the data to rebuild it from." }
  ];

  // Step 1: one turn of a support agent. `separate` and `ultra` name the system each lookup reaches.
  var TURN = {
    ask: "Where’s my order?",
    steps: [
      { what: "Load the conversation", kind: "Session state", separate: "cache", ultra: "redis" },
      { what: "Recall what it knows about the shopper", kind: "Agent memory", separate: "memory", ultra: "terra" },
      { what: "Look up the order", kind: "Order record", separate: "primary", ultra: "terra" },
      { what: "Check the carrier’s tracking", kind: "Cached tool result", separate: "cache", ultra: "redis" },
      { what: "Save what it learned, and reply", kind: "Agent memory", separate: "memory", ultra: "terra" }
    ]
  };
  var SEPARATE = [
    { id: "cache", name: "Cache", holds: "Sessions, tool results" },
    { id: "primary", name: "Primary database", holds: "Orders" },
    { id: "memory", name: "Memory store", holds: "Agent memory" }
  ];
  var ULTRA_DBS = [
    { id: "redis", name: "Redis", holds: "Sessions, tool results" },
    { id: "terra", name: "Redis Terra", holds: "Orders, agent memory" }
  ];
  var TICK_MS = 900;

  /* --------------------------------------------------------------- helpers */

  function fmtGib(gib) {
    if (gib >= 1024) return trim(gib / 1024) + " TiB";
    return trim(gib) + " GiB";
  }
  function trim(n) {
    return String(Math.round(n * 10) / 10);
  }
  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }
  function pressed(on) { return ' aria-pressed="' + (on ? "true" : "false") + '"'; }
  function maxSizeIndex(maxGib) {
    var last = 0;
    SIZES.forEach(function (s, i) { if (s <= maxGib) last = i; });
    return last;
  }

  /* ---------------------------------------------------------------- widget */

  function boot(root) {
    var uid = "ultra-" + Math.random().toString(36).slice(2, 8);
    var state = {
      step: 1,
      mode: "separate",
      active: -1,         // the turn step being played; -1 before Play, TURN.steps.length once done
      timer: null,
      workload: WORKLOADS[0].id,
      rebuild: WORKLOADS[0].rebuild,
      type: "redis",
      arch: "memory",
      sizeIdx: SIZES.indexOf(64),
      ramPercent: 100
    };

    function workload() {
      return WORKLOADS.filter(function (w) { return w.id === state.workload; })[0];
    }
    function chosenType() { return state.rebuild ? "redis" : "terra"; }

    function applyTypeDefaults(type) {
      var t = TYPES[type];
      state.type = type;
      state.arch = t.arch;
      state.ramPercent = t.ramPercent;
      state.sizeIdx = SIZES.indexOf(t.sizeGib);
    }

    function stopPlay() {
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
    }

    function play() {
      stopPlay();
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) { state.active = TURN.steps.length; render('[data-action="play"]'); return; }
      state.active = 0;
      render();
      (function next() {
        state.timer = setTimeout(function () {
          state.active += 1;
          render();
          if (state.active < TURN.steps.length) next();
          else { state.timer = null; render('[data-action="play"]'); }
        }, TICK_MS);
      })();
    }

    function systemBox(sys, steps, extraClass) {
      var on = state.active >= 0 && state.active < steps.length && steps[state.active] === sys.id;
      var used = steps.slice(0, Math.min(state.active + 1, steps.length)).indexOf(sys.id) !== -1 && state.active >= 0;
      return '<div class="ultra-sys' + (extraClass || "") + (on ? " is-on" : "") + (used && !on ? " is-used" : "") + '">' +
        '<span class="ultra-sysname">' + sys.name + "</span>" +
        '<span class="ultra-sysholds">' + sys.holds + "</span></div>";
    }

    function stepBigPicture() {
      var ultra = state.mode === "ultra";
      var targets = TURN.steps.map(function (s) { return ultra ? s.ultra : s.separate; });
      var done = state.active >= TURN.steps.length;

      var modeSegs = [["separate", "Separate systems"], ["ultra", "Redis Ultra"]].map(function (m) {
        return '<button type="button" class="ultra-seg" data-mode="' + m[0] + '"' + pressed(m[0] === state.mode) + ">" + m[1] + "</button>";
      }).join("");

      var list = TURN.steps.map(function (s, i) {
        var cls = i === state.active ? " is-on" : (i < state.active ? " is-done" : "");
        var where = ultra ? ULTRA_DBS.filter(function (d) { return d.id === s.ultra; })[0].name
                          : SEPARATE.filter(function (d) { return d.id === s.separate; })[0].name;
        return '<li class="ultra-turnstep' + cls + '"><span>' + s.what + '</span><span class="ultra-turnwhere">' + s.kind + " → " + where + "</span></li>";
      }).join("");

      var diagram = ultra
        ? '<div class="ultra-platform' + (state.active >= 0 && !done ? " is-on" : "") + '"><span class="rcr-lbl">Redis Ultra</span>' +
            '<div class="ultra-systems">' + ULTRA_DBS.map(function (d) { return systemBox(d, targets); }).join("") + "</div>" +
            '<span class="rcr-faint">One network, one console</span></div>'
        : '<div class="ultra-systems ultra-systems-3">' + SEPARATE.map(function (d) { return systemBox(d, targets, " is-separate"); }).join("") + "</div>" +
            '<span class="rcr-faint">Three systems, each with its own network and console</span>';

      var n = ultra ? 1 : SEPARATE.length;
      var tally = '<table class="ultra-facts ultra-tally"><tbody>' +
        "<tr><th>Systems to run</th><td>" + n + "</td></tr>" +
        "<tr><th>Consoles to sign in to</th><td>" + n + "</td></tr>" +
        "<tr><th>Networks to connect to your VPC</th><td>" + n + "</td></tr>" +
        "</tbody></table>";

      return '<p class="rcr-lede">One turn of a support agent reads a session, the agent’s memory, an order, and a tool result. Play the turn on separate systems, then on Redis Ultra.</p>' +
        '<div class="ultra-segs" role="group" aria-label="Compare" style="margin-bottom:12px">' + modeSegs + "</div>" +
        '<div class="rcr-split">' +
          '<div class="rcr-card">' +
            '<div class="rcr-msg rcr-user" style="margin-bottom:10px">' + TURN.ask + "</div>" +
            '<ol class="ultra-turn">' + list + "</ol>" +
            '<div class="rcr-next"><button type="button" class="rcr-btn rcr-btn-primary" data-action="play"' + (state.timer ? " disabled" : "") + ">" +
              (state.timer ? "Playing…" : (done ? "Play again" : "Play the turn")) + "</button></div>" +
          "</div>" +
          '<div class="rcr-card" aria-live="polite">' + diagram + tally +
            (done && ultra ? '<p class="rcr-note">Every lookup in the turn stayed on one platform: the cache, the primary database, and the agent’s context.</p>' : "") +
            (done && !ultra ? '<p class="rcr-note">The turn crossed three systems. Switch to <strong>Redis Ultra</strong> and play it again.</p>' : "") +
          "</div>" +
        "</div>" +
        '<div class="rcr-next"><button type="button" class="rcr-btn rcr-btn-primary" data-action="choose">Choose a type</button></div>';
    }

    function tabs() {
      var names = ["The big picture", "Choose a type", "Size it with Redis Flex"];
      return '<div class="rcr-tabs" role="tablist" aria-label="Demo steps">' + names.map(function (n, i) {
        var s = i + 1, on = state.step === s;
        return '<button type="button" class="rcr-tab" role="tab" id="' + uid + '-tab' + s + '" aria-controls="' + uid + '-panel"' +
          ' aria-selected="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-step="' + s + '"><span class="rcr-n">' + s + "</span>" + n + "</button>";
      }).join("") + "</div>";
    }

    function stepChoose() {
      var w = workload(), t = TYPES[chosenType()];
      var chips = WORKLOADS.map(function (x) {
        return '<button type="button" class="rcr-chip" data-workload="' + x.id + '"' + pressed(x.id === state.workload) + ">" + x.label + "</button>";
      }).join("");
      var traits = t.traits.map(function (s) { return "<li>" + s + "</li>"; }).join("");
      return '<p class="rcr-lede">Pick a workload. One rule decides the type: if the data can be rebuilt from another source, choose Redis. If it can’t, choose Redis Terra.</p>' +
        '<div class="rcr-chips" role="group" aria-label="Workloads">' + chips + "</div>" +
        '<div class="rcr-split">' +
          '<div class="rcr-card">' +
            '<p class="ultra-q">Can this data be rebuilt from another source?</p>' +
            '<div class="ultra-answers" role="group" aria-label="Answer">' +
              '<button type="button" class="rcr-btn ultra-answer" data-rebuild="yes"' + pressed(state.rebuild) + ">Yes</button>" +
              '<button type="button" class="rcr-btn ultra-answer" data-rebuild="no"' + pressed(!state.rebuild) + ">No</button>" +
            "</div>" +
            (w.depends ? '<p class="ultra-depends">It depends</p>' : "") +
            '<p class="ultra-why">' + w.why + "</p>" +
          "</div>" +
          '<div class="rcr-card" aria-live="polite">' +
            '<p class="rcr-lbl">Choose</p>' +
            '<p class="ultra-type">' + t.name + "</p>" +
            '<ul class="ultra-traits">' + traits + "</ul>" +
            '<table class="ultra-facts"><tbody>' +
              "<tr><th>Consistency</th><td>" + t.consistency + "</td></tr>" +
              "<tr><th>Default memory architecture</th><td>" + ARCH[t.arch].name + "</td></tr>" +
              "<tr><th>Default dataset size</th><td>" + fmtGib(t.sizeGib) + "</td></tr>" +
              "<tr><th>Replicas</th><td>" + t.replicas + "</td></tr>" +
            "</tbody></table>" +
            '<p class="rcr-note">In the Ultra console, select <strong>' + t.create + "</strong> on the <strong>Overview</strong> page.</p>" +
          "</div>" +
        "</div>" +
        '<div class="rcr-next"><button type="button" class="rcr-btn rcr-btn-primary" data-action="size">Size it with Redis Flex</button></div>';
    }

    // The card showing where the dataset lives. Redrawn on its own while the size slider moves, so the
    // slider isn't replaced mid-drag.
    function placementCard() {
      var t = TYPES[state.type], size = SIZES[state.sizeIdx];
      var pct = state.arch === "memory" ? 100 : state.ramPercent;
      var ram = size * pct / 100, ssd = size - ram;
      return '<div class="rcr-card" aria-live="polite" data-placement>' +
          '<p class="rcr-lbl">Where ' + fmtGib(size) + " lives</p>" +
          '<div class="ultra-bar" role="img" aria-label="' + fmtGib(ram) + " in RAM" + (ssd > 0 ? ", " + fmtGib(ssd) + " on SSD" : "") + '">' +
            '<span class="ultra-bar-ram" style="width:' + pct + '%">' + (pct >= 15 ? "RAM" : "") + "</span>" +
            (ssd > 0 ? '<span class="ultra-bar-ssd" style="width:' + (100 - pct) + '%">SSD</span>' : "") +
          "</div>" +
          '<div class="ultra-legend">' +
            '<span><span class="ultra-swatch ultra-swatch-ram"></span>RAM: ' + fmtGib(ram) + " (" + pct + "%)</span>" +
            (ssd > 0 ? '<span><span class="ultra-swatch ultra-swatch-ssd"></span>SSD: ' + fmtGib(ssd) + " (" + (100 - pct) + "%)</span>" : "") +
          "</div>" +
          '<table class="ultra-facts" style="margin-top:12px"><tbody>' +
            "<tr><th>Type</th><td>" + t.name + "</td></tr>" +
            "<tr><th>Consistency</th><td>" + t.consistency + "</td></tr>" +
            "<tr><th>Replicas</th><td>" + t.replicas + " (set by the type)</td></tr>" +
          "</tbody></table>" +
          '<p class="rcr-note">The console’s create page uses these sizes, tiers, and RAM shares. You can change the size after you create the database, but not the tier.</p>' +
        "</div>";
    }

    function stepSize() {
      var a = ARCH[state.arch];
      var maxIdx = maxSizeIndex(a.maxGib);
      if (state.sizeIdx > maxIdx) state.sizeIdx = maxIdx;
      var size = SIZES[state.sizeIdx];

      var typeSegs = Object.keys(TYPES).map(function (k) {
        return '<button type="button" class="ultra-seg" data-type="' + k + '"' + pressed(k === state.type) + ">" + TYPES[k].name + "</button>";
      }).join("");
      var archSegs = Object.keys(ARCH).map(function (k) {
        return '<button type="button" class="ultra-seg" data-arch="' + k + '"' + pressed(k === state.arch) + ">" + ARCH[k].name + "</button>";
      }).join("");
      var tierSegs = TIERS.map(function (tier) {
        var on = state.arch === "tiered" && tier.percent === state.ramPercent;
        return '<button type="button" class="ultra-seg" data-tier="' + tier.percent + '"' + pressed(on) +
          (state.arch === "memory" ? " disabled" : "") + ">" + tier.name + " · " + tier.percent + "% RAM</button>";
      }).join("");

      return '<p class="rcr-lede">Redis Flex keeps frequently used data in RAM and the rest on SSD, so a Flex database holds up to 100 GiB. The performance tier sets how much of the dataset stays in RAM.</p>' +
        '<div class="rcr-split">' +
          '<div class="rcr-card ultra-controls">' +
            '<div class="ultra-row"><span class="rcr-lbl" id="' + uid + '-type">Type</span>' +
              '<div class="ultra-segs" role="group" aria-labelledby="' + uid + '-type">' + typeSegs + "</div></div>" +
            '<div class="ultra-row"><span class="rcr-lbl" id="' + uid + '-arch">Memory architecture</span>' +
              '<div class="ultra-segs" role="group" aria-labelledby="' + uid + '-arch">' + archSegs + "</div></div>" +
            '<div class="ultra-row"><label class="rcr-lbl" for="' + uid + '-size">Dataset size</label>' +
              '<div class="ultra-size"><input type="range" id="' + uid + '-size" min="0" max="' + maxIdx + '" step="1" value="' + state.sizeIdx + '"' +
              ' aria-valuetext="' + fmtGib(size) + '" data-size>' +
              '<span class="ultra-sizeval" aria-hidden="true">' + fmtGib(size) + "</span></div>" +
              '<span class="rcr-faint">' + a.name + ": 1 GiB to " + fmtGib(a.maxGib) + "</span></div>" +
            '<div class="ultra-row"><span class="rcr-lbl" id="' + uid + '-tier">Performance tier</span>' +
              '<div class="ultra-segs" role="group" aria-labelledby="' + uid + '-tier">' + tierSegs + "</div>" +
              (state.arch === "memory" ? '<span class="rcr-faint">Tiers apply to Flex. In-memory keeps the whole dataset in RAM.</span>' : "") +
            "</div>" +
          "</div>" +
          placementCard() +
        "</div>" +
        '<div class="rcr-next"><button type="button" class="rcr-btn rcr-prev" data-action="choose">Back to choose a type</button></div>';
    }

    function render(focusSel) {
      root.innerHTML = tabs() + '<div role="tabpanel" id="' + uid + '-panel" aria-labelledby="' + uid + "-tab" + state.step + '">' +
        (state.step === 1 ? stepBigPicture() : state.step === 2 ? stepChoose() : stepSize()) + "</div>";
      if (focusSel) {
        var f = root.querySelector(focusSel);
        if (f) f.focus();
      }
    }

    root.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b || b.disabled) return;
      var d = b.dataset;
      if (d.step) { goTo(+d.step); }
      else if (d.mode) { stopPlay(); state.mode = d.mode; state.active = -1; render('[data-mode="' + d.mode + '"]'); }
      else if (d.action === "play") { play(); }
      else if (d.workload) { state.workload = d.workload; state.rebuild = workload().rebuild; render('[data-workload="' + d.workload + '"]'); }
      else if (d.rebuild) { state.rebuild = d.rebuild === "yes"; render('[data-rebuild="' + d.rebuild + '"]'); }
      else if (d.action === "size") { applyTypeDefaults(chosenType()); state.sized = true; goTo(3); }
      else if (d.action === "choose") { goTo(2); }
      else if (d.type) { applyTypeDefaults(d.type); render('[data-type="' + d.type + '"]'); }
      else if (d.arch) {
        state.arch = d.arch;
        state.ramPercent = d.arch === "memory" ? 100 : (state.ramPercent === 100 ? 20 : state.ramPercent);
        render('[data-arch="' + d.arch + '"]');
      }
      else if (d.tier) { state.ramPercent = +d.tier; render('[data-tier="' + d.tier + '"]'); }
    });

    root.addEventListener("input", function (e) {
      if (!e.target.hasAttribute("data-size")) return;
      state.sizeIdx = +e.target.value;
      var label = fmtGib(SIZES[state.sizeIdx]);
      e.target.setAttribute("aria-valuetext", label);
      root.querySelector(".ultra-sizeval").textContent = label;
      root.querySelector("[data-placement]").replaceWith(el(placementCard()));
    });

    function goTo(step) {
      stopPlay();
      if (state.step === 1) state.active = -1;   // leaving the big picture resets its turn
      state.step = step;
      if (step === 3 && !state.sized) { applyTypeDefaults(chosenType()); state.sized = true; }
      render('[data-step="' + step + '"]');
    }

    // Arrow keys move between the step tabs.
    root.addEventListener("keydown", function (e) {
      if (!e.target.classList.contains("rcr-tab") || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      goTo((state.step + (e.key === "ArrowRight" ? 0 : 1)) % 3 + 1);
      e.preventDefault();
    });

    render();
  }

  window.UltraDemo = {};

  function start() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-ultra-demo]"), boot);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
