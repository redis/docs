/* =========================================================================
   Redis Cloud agent builder

   Builds, from four choices, everything a developer needs to stand up a
   customer support agent on Redis Cloud with Redis Agent Memory:

     1. Connect:    MCP configuration for their coding agent, for the Redis
                    Cloud remote MCP server and Redis Docs MCP.
     2. Set up:     a prompt that has the coding agent create the database and
                    the Agent Memory store through the Redis Cloud MCP server,
                    plus the configuration for the store's own MCP endpoint.
     3. Agent code: the support agent, from static/code/rc-agent-builder/.
     4. Notebook:   a Python notebook to run against the new store.

   Nothing here calls a service. Every value the reader must supply stays an
   angle-bracket placeholder, and no API key is ever part of the output.

   The configuration formats follow content/integrate/redis-mcp/remote-cloud-mcp.md
   and content/develop/setup/build-with-an-agent.md; the SDK calls follow the
   Agent Memory quickstart, developer guide, and MCP examples under
   local_examples/iris/agent-memory/. Change them together.
   ========================================================================= */
(function () {
  "use strict";

  var CLOUD_MCP_URL = "https://cloud.mcp.redis.io/mcp";
  var DOCS_MCP_URL = "https://redis.io/mcp";
  var STORE_MCP_URL = "<data-plane-endpoint>/iris/data/v1/agent-memory/stores/<store-id>/mcp";
  var API_KEY_DOCS = "https://redis.io/docs/latest/operate/iris/agent-memory/view-service/#create-an-api-key";
  var REQUIREMENTS_DOCS = "https://redis.io/docs/latest/operate/iris/agent-memory/create-service/";

  var CLIENTS = {
    claude: { name: "Claude Code" },
    cursor: { name: "Cursor" },
    vscode: { name: "VS Code" },
    codex: { name: "Codex" }
  };

  var LANGS = {
    python: { name: "Python", file: "support_agent.py", hl: "python", run: "python support_agent.py" },
    javascript: { name: "JavaScript", file: "support_agent.js", hl: "javascript", run: "node support_agent.js" }
  };

  /* ---------- values from the form ---------- */

  // The product name lands in code strings and comments, so keep it to characters that need no escaping.
  function cleanProduct(raw) {
    var name = String(raw || "").replace(/[^A-Za-z0-9 .&-]/g, "").replace(/\s+/g, " ").trim();
    return name || "Acme";
  }

  function cleanRegion(raw) {
    return String(raw || "").replace(/[^A-Za-z0-9-]/g, "").trim() || "us-east-1";
  }

  function slugFor(product) {
    var slug = product.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return (slug || "acme") + "-support";
  }

  function readState(form) {
    var product = cleanProduct(form.product.value);
    return {
      client: form.querySelector('input[name="client"]:checked').value,
      lang: form.querySelector('input[name="lang"]:checked').value,
      product: product,
      slug: slugFor(product),
      cloud: form.cloud.value,
      region: cleanRegion(form.region.value)
    };
  }

  /* ---------- 1. Connect ---------- */

  function connectFor(client) {
    switch (client) {
      case "claude":
        return {
          step: "In a terminal, in your project folder, run these commands in order. Replace <your-api-account-key> and <your-api-user-key> with your keys. Export the two variables first, as the Agents page in the Redis Cloud console shows. Redis Cloud MCP needs them even though the claude mcp add command also passes the keys.",
          start: "In the same terminal, start Claude Code in your project folder: run claude. Use Claude Code in the terminal, not the Claude Code panel in VS Code, which can't show the approval request that creating the Agent Memory store needs.",
          lang: "bash",
          text:
            'export REDIS_CLOUD_API_KEY="<your-api-account-key>"\n' +
            'export REDIS_CLOUD_SECRET_KEY="<your-api-user-key>"\n' +
            "claude mcp add --scope user --transport http redis-cloud " + CLOUD_MCP_URL + " \\\n" +
            '  --header "x-api-key: <your-api-account-key>" \\\n' +
            '  --header "x-api-secret-key: <your-api-user-key>"\n' +
            "claude mcp add --transport http redis-docs " + DOCS_MCP_URL
        };
      case "cursor":
        return {
          step: "Open ~/.cursor/mcp.json, or create it, and add these servers. Replace <your-api-account-key> and <your-api-user-key> with your keys.",
          start: "Restart Cursor and open your project folder.",
          lang: "json",
          text: JSON.stringify({
            mcpServers: {
              "redis-cloud": {
                url: CLOUD_MCP_URL,
                headers: { "x-api-key": "<your-api-account-key>", "x-api-secret-key": "<your-api-user-key>" }
              },
              "redis-docs": { url: DOCS_MCP_URL }
            }
          }, null, 2)
        };
      case "vscode":
        return {
          step: "Set the REDIS_CLOUD_API_KEY and REDIS_CLOUD_API_SECRET_KEY environment variables to your API account key and API user key. Then add these servers to .vscode/mcp.json in your project folder.",
          start: "Start VS Code from the same terminal, so it sees the variables, and open the Chat view in agent mode.",
          lang: "json",
          text: JSON.stringify({
            servers: {
              "redis-cloud": {
                type: "http",
                url: CLOUD_MCP_URL,
                headers: { "x-api-key": "${env:REDIS_CLOUD_API_KEY}", "x-api-secret-key": "${env:REDIS_CLOUD_API_SECRET_KEY}" }
              },
              "redis-docs": { type: "http", url: DOCS_MCP_URL }
            }
          }, null, 2)
        };
      default:
        return {
          step: "Set the REDIS_CLOUD_API_KEY and REDIS_CLOUD_API_SECRET_KEY environment variables to your API account key and API user key. Then add these servers to ~/.codex/config.toml.",
          start: "Start Codex in your project folder, from the same terminal: run codex.",
          lang: "toml",
          text:
            "[mcp_servers.redis-cloud]\n" +
            'url = "' + CLOUD_MCP_URL + '"\n' +
            'env_http_headers = { "x-api-key" = "REDIS_CLOUD_API_KEY", "x-api-secret-key" = "REDIS_CLOUD_API_SECRET_KEY" }\n\n' +
            "[mcp_servers.redis-docs]\n" +
            'url = "' + DOCS_MCP_URL + '"'
        };
    }
  }

  function skillsFor(client) {
    var text = "npx skills add redis/agent-skills";
    if (client === "claude") text += "\n# or, inside Claude Code:\n# /plugin marketplace add redis/agent-skills";
    if (client === "cursor") text += "\n# or, inside Cursor:\n# /add-plugin redis";
    return text;
  }

  /* ---------- 2. Set up ---------- */

  function setupPrompt(s, code) {
    var lang = LANGS[s.lang];
    return [
      "Set up Redis Cloud for a customer support agent for " + s.product + ". Use the redis-cloud MCP server for every Redis Cloud change, and the redis-docs MCP server to look up the Redis documentation. Never print, log, or ask me to paste an API key. Save every file in the current folder, not in a new or temporary folder.",
      "",
      "1. List my Redis Cloud subscriptions and databases. If I already have a free Redis Cloud Essentials database that Redis Agent Memory can use, ask me whether to use it.",
      "2. Otherwise, create a free Essentials subscription and database on " + s.cloud + " in " + s.region + ", named " + s.slug + "-db. If no free Essentials plan is available there, list the regions that have one and ask me to choose. Agent Memory has database requirements, such as the Redis version, a public endpoint, the default user, and vector search. Check them in the Redis docs (" + REQUIREMENTS_DOCS + ") before you create the database.",
      "3. Create an Agent Memory store named " + s.slug + " that uses that database. I'll approve the change in this client.",
      "4. Wait until the store is ready, then tell me its data-plane endpoint and store ID. If the server doesn't return them, tell me to copy the Store ID and the URL from the URL List on the store's Configuration tab in the Redis Cloud console.",
      "5. Create a .env file with IRIS_AGENT_MEMORY_URL and IRIS_AGENT_MEMORY_STORE_ID set, and with these names left empty for me to fill in: IRIS_AGENT_MEMORY_API_KEY, LLM_API_KEY, LLM_MODEL, LLM_API_BASE_URL. Add .env to .gitignore, and create .env.example with the same names and no values. Then tell me to create an API key with write access to the store in the Redis Cloud console (" + API_KEY_DOCS + ") and put it in .env myself.",
      "6. Save the code below as " + lang.file + ". Install the dependencies listed in its header comment, then tell me to fill in .env and run it with: " + lang.run + ". Also tell me the full path of the folder that has .env.",
      "",
      "```" + lang.hl,
      code.replace(/\s+$/, ""),
      "```"
    ].join("\n");
  }

  function storeFor(client) {
    switch (client) {
      case "claude":
        return {
          lang: "bash",
          text:
            'claude mcp add --transport http agent-memory "' + STORE_MCP_URL + '" \\\n' +
            '  --header "Authorization: Bearer <agent-memory-api-key>"'
        };
      case "cursor":
        return {
          lang: "json",
          text: JSON.stringify({
            mcpServers: {
              "agent-memory": { url: STORE_MCP_URL, headers: { Authorization: "Bearer <agent-memory-api-key>" } }
            }
          }, null, 2)
        };
      case "vscode":
        return {
          lang: "json",
          text: JSON.stringify({
            servers: {
              "agent-memory": {
                type: "http",
                url: STORE_MCP_URL,
                headers: { Authorization: "Bearer ${env:IRIS_AGENT_MEMORY_API_KEY}" }
              }
            }
          }, null, 2)
        };
      default:
        return {
          lang: "toml",
          text:
            "[mcp_servers.agent-memory]\n" +
            'url = "' + STORE_MCP_URL + '"\n' +
            'bearer_token_env_var = "IRIS_AGENT_MEMORY_API_KEY"'
        };
    }
  }

  /* ---------- 3. Agent code ---------- */

  var templateCache = {};

  function loadTemplate(base, file) {
    if (!templateCache[file]) {
      templateCache[file] = fetch(base.replace(/\/$/, "") + "/" + file).then(function (res) {
        if (!res.ok) throw new Error(file + ": HTTP " + res.status);
        return res.text();
      });
    }
    return templateCache[file];
  }

  function fillTemplate(text, s) {
    return text.replace(/__PRODUCT__/g, s.product).replace(/__AGENT_ID__/g, s.slug + "-agent");
  }

  /* ---------- 4. Notebook ---------- */

  function md(lines) { return { cell_type: "markdown", metadata: {}, source: toSource(lines) }; }
  function py(lines) { return { cell_type: "code", metadata: {}, execution_count: null, outputs: [], source: toSource(lines) }; }
  function toSource(lines) {
    return lines.map(function (line, i) { return i < lines.length - 1 ? line + "\n" : line; });
  }

  function notebookCells(s) {
    return [
      md([
        "# " + s.product + " support agent playground",
        "",
        "Run these cells against your Redis Agent Memory store. They read the connection values from the `.env` file in this folder: `IRIS_AGENT_MEMORY_URL`, `IRIS_AGENT_MEMORY_STORE_ID`, and `IRIS_AGENT_MEMORY_API_KEY`. The MCP cells need a key with write access to the store."
      ]),
      py(["%pip install 'redis-iris>=1.4.0' python-dotenv mcp==2.3.0 httpx2==2.13.1"]),
      md(["## Connect to the store", "", "Check that the store and each of its features are healthy."]),
      py([
        "import time",
        "",
        "from dotenv import load_dotenv",
        "from redis_iris.agent_memory import AgentMemory",
        "",
        "load_dotenv()",
        "",
        'CUSTOMER_ID = "demo-customer"',
        'SESSION_ID = "playground-session"',
        "",
        'memory = AgentMemory.from_env(assistant_id="' + s.slug + '-agent")',
        "health = memory.client.store_health()",
        "print(health.status.value)",
        "for name, feature in health.features.items():",
        '    print(f"  {name}: {feature.status.value}")'
      ]),
      md(["## Save a support conversation", "", "The customer is the owner of the conversation. The agent's replies use the `assistant_id` you passed to `AgentMemory.from_env()`."]),
      py([
        "conversation = memory.conversation(owner=CUSTOMER_ID, session_id=SESSION_ID)",
        "conversation.user(",
        '    "My ' + s.product + ' invoice for March is wrong. I\'m on the Pro plan. Please email me rather than call."',
        ")",
        'conversation.assistant("Sorry about that. I\'ve flagged the March invoice for review and will follow up by email.")',
        "",
        "for event in conversation.transcript().events:",
        "    print(event.role, event.actor_id, event.text)"
      ]),
      md(["## Recall what the agent learned", "", "Agent Memory extracts long-term memories from the conversation in the background, so this cell can wait a few minutes for the first result."]),
      py([
        'question = "How does the customer want to be contacted, and which plan are they on?"',
        "for _ in range(30):",
        "    known = memory.recall(question, owner=CUSTOMER_ID)",
        "    if known:",
        "        break",
        "    time.sleep(10)",
        "print(known.as_prompt())"
      ]),
      md(["## Use the store's MCP tools", "", "These are the tools an MCP client sees on the store's endpoint. List them, then search the customer's memories."]),
      py([
        "import json",
        "import os",
        "from uuid import uuid4",
        "",
        "import httpx2",
        "from mcp import Client",
        "from mcp.client.streamable_http import streamable_http_client",
        "",
        "STORE_MCP_URL = (",
        "    f\"{os.environ['IRIS_AGENT_MEMORY_URL'].rstrip('/')}\"",
        "    f\"/iris/data/v1/agent-memory/stores/{os.environ['IRIS_AGENT_MEMORY_STORE_ID']}/mcp\"",
        ")",
        "AUTH = {\"Authorization\": f\"Bearer {os.environ['IRIS_AGENT_MEMORY_API_KEY']}\"}",
        "",
        "",
        "def read_result(result):",
        "    if result.is_error:",
        '        raise RuntimeError(f"Agent Memory tool failed: {result.content}")',
        "    if result.structured_content is not None:",
        "        return result.structured_content",
        '    return json.loads(next(block.text for block in result.content if block.type == "text"))',
        "",
        "",
        "async with httpx2.AsyncClient(headers=AUTH) as http:",
        "    async with Client(streamable_http_client(STORE_MCP_URL, http_client=http)) as client:",
        '        print("Tools:", [tool.name for tool in (await client.list_tools()).tools])',
        "        found = await client.call_tool(",
        '            "search_long_term_memory",',
        '            {"text": "How does the customer want to be contacted?", "owner_id": CUSTOMER_ID, "limit": 3},',
        "        )",
        "        print(json.dumps(read_result(found), indent=2))"
      ]),
      md(["## Add a memory yourself", "", "Store a fact your support team already knows about the customer, so the agent can use it from the first message. A rerun reports the existing ID in `errors` and leaves the memory unchanged."]),
      py([
        "async with httpx2.AsyncClient(headers=AUTH) as http:",
        "    async with Client(streamable_http_client(STORE_MCP_URL, http_client=http)) as client:",
        "        created = await client.call_tool(",
        '            "create_long_term_memories",',
        "            {",
        '                "idempotency_key": str(uuid4()),',
        '                "memories": [',
        "                    {",
        '                        "id": "playground-preferred-language",',
        '                        "text": "The customer prefers support in Spanish.",',
        '                        "owner_id": CUSTOMER_ID,',
        '                        "topics": ["support"],',
        "                    }",
        "                ],",
        "            },",
        "        )",
        "        print(json.dumps(read_result(created), indent=2))"
      ]),
      md([
        "## Next",
        "",
        "Run `support_agent.py` with the same `.env` file and the customer ID `demo-customer`. The agent recalls what this notebook stored about the customer."
      ])
    ];
  }

  function notebookJson(s) {
    return JSON.stringify({
      cells: notebookCells(s),
      metadata: {
        kernelspec: { display_name: "Python 3", language: "python", name: "python3" },
        language_info: { name: "python" }
      },
      nbformat: 4,
      nbformat_minor: 5
    }, null, 1) + "\n";
  }

  function notebookPreview(s) {
    return notebookCells(s).map(function (cell) {
      var text = cell.source.join("");
      return cell.cell_type === "markdown" ? text.replace(/^/gm, "# ").replace(/^# # /gm, "# ") : text;
    }).join("\n\n# ----\n\n");
  }

  /* ---------- rendering ---------- */

  var ICONS = {
    copy: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 43.95q-1.2 0-2.1-.9-.9-.9-.9-2.1V10.8h3v30.15h23.7v3Zm6-6q-1.2 0-2.1-.9-.9-.9-.9-2.1v-28q0-1.2.9-2.1.9-.9 2.1-.9h22q1.2 0 2.1.9.9.9.9 2.1v28q0 1.2-.9 2.1-.9.9-2.1.9Zm0-3h22v-28H15v28Zm0 0v-28 28Z"/></svg>',
    copied: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16l-6-6h4V4h4v6h4l-6 6zm-6 2h12v2H6v-2z"/></svg>'
  };

  function iconButton(icon, label) {
    var b = document.createElement("button");
    b.type = "button";
    b.innerHTML = ICONS[icon];
    b.title = label;
    b.setAttribute("aria-label", label);
    return b;
  }

  function copyText(text, button) {
    var done = function () {
      button.innerHTML = ICONS.copied;
      button.title = "Copied";
      button.setAttribute("aria-label", "Copied");
      setTimeout(function () {
        button.innerHTML = ICONS.copy;
        button.title = "Copy";
        button.setAttribute("aria-label", "Copy");
      }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    }
  }

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // One code block with its actions. `file` adds a Download button.
  function renderBlock(host, text, lang, file, type, wrap) {
    host.textContent = "";
    host.classList.toggle("rcab-two-actions", !!file);
    var bar = document.createElement("div");
    bar.className = "rcab-actions";
    var copy = iconButton("copy", "Copy");
    copy.addEventListener("click", function () { copyText(text, copy); });
    bar.appendChild(copy);
    if (file) {
      var save = iconButton("download", "Download " + file.name);
      save.addEventListener("click", function () { download(file.name, file.text, type); });
      bar.appendChild(save);
    }
    var pre = document.createElement("pre");
    var code = document.createElement("code");
    code.className = "language-" + lang + (wrap ? " rcab-wrap" : "");
    code.textContent = text;
    pre.appendChild(code);
    host.appendChild(bar);
    host.appendChild(pre);
  }

  function setupTabs(root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    function select(tab) {
      tabs.forEach(function (t) {
        var on = t === tab;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        root.querySelector("#" + t.getAttribute("aria-controls")).hidden = !on;
      });
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-goto]"), function (button) {
      button.addEventListener("click", function () {
        var tab = root.querySelector("#" + button.getAttribute("data-goto"));
        select(tab);
        tab.focus();
        tab.scrollIntoView({ block: "nearest" });
      });
    });
    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () { select(tab); });
      tab.addEventListener("keydown", function (e) {
        var next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
        if (next === null) return;
        e.preventDefault();
        var t = tabs[(next + tabs.length) % tabs.length];
        select(t);
        t.focus();
      });
    });
  }

  function init(root) {
    if (root.dataset.rcabReady) return;
    root.dataset.rcabReady = "1";
    var form = root.querySelector(".rcab-form");
    var base = root.getAttribute("data-template-base") || "/code/rc-agent-builder";
    var slot = function (name) { return root.querySelector('[data-rcab="' + name + '"]'); };
    var renderId = 0;

    function render() {
      var s = readState(form);
      var id = ++renderId;
      var lang = LANGS[s.lang];

      var connect = connectFor(s.client);
      slot("connect-step").textContent = connect.step;
      slot("start-step").textContent = connect.start;
      slot("run-cmd").textContent = lang.run;
      renderBlock(slot("connect"), connect.text, connect.lang);
      renderBlock(slot("skills"), skillsFor(s.client), "bash");

      slot("prompt").textContent = "Loading the prompt...";
      var store = storeFor(s.client);
      renderBlock(slot("store"), store.text, store.lang);

      slot("code-lede").textContent =
        "You don't need to copy this. The setup prompt in 2. Set up includes it, and your coding agent saves it as " + lang.file + ". It's here to read, or to download if you'd rather set up by hand.";
      loadTemplate(base, lang.file).then(function (text) {
        if (id !== renderId) return;
        var code = fillTemplate(text, s);
        renderBlock(slot("code"), code, lang.hl, { name: lang.file, text: code });
        renderBlock(slot("prompt"), setupPrompt(s, code), "text");
      }, function () {
        if (id !== renderId) return;
        slot("code").textContent = "The agent code couldn't load. Reload the page to try again.";
        slot("prompt").textContent = "The prompt couldn't load. Reload the page to try again.";
      });

      var nb = notebookJson(s);
      renderBlock(slot("notebook"), notebookPreview(s), "python", { name: s.slug + "-playground.ipynb", text: nb }, "application/x-ipynb+json", true);
    }

    form.addEventListener("change", render);
    form.addEventListener("input", render);
    setupTabs(root);
    render();
  }

  function start() {
    Array.prototype.forEach.call(document.querySelectorAll(".rcab"), init);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
