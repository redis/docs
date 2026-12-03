---
alwaysopen: false
categories:
- docs
- develop
- ai
description: Add or update FAQs and skills in a playbook.
hideListLinks: true
linktitle: Proposals
title: Proposals
weight: 40
exampleClientOrder:
- Python (Iris)
- TypeScript (Iris)
- CLI (Iris)
- cURL (Iris)
aliases:
- /develop/ai/context-engine/agent-playbook/proposals/
---

Use *proposals* to review suggested frequently asked questions (FAQs) and skills before publishing them.

- Accept an `ADD` proposal to create [an FAQ](#add-an-faq) or [a skill](#add-a-skill).
- Accept an `UPDATE` proposal to [append a version to an existing entry](#update-an-existing-entry).

Both actions produce an unpublished version. Publish the version when you’re ready for agents to use it.

![In this ADD example, a proposal enters the inbox with candidate content and evidence. Acceptance creates an unpublished FAQ. Publication makes it available to agents. Dismissal or inbox expiration moves the proposal to trash, where it can be restored before its retention deadline.](/images/ai/context-engine/agent-playbook-proposals.svg)
{width="700"}

## Before you begin

1. Choose a test playbook. Your application programming interface (API) key needs permissions for the steps you’ll run.

    - `read` to inspect proposals.
    - `propose` to submit proposals and attach evidence.
    - `write` to edit, accept, dismiss, restore, or purge proposals.
    - `publish` to publish the accepted entry.
1. Install the client you’ll use. For Python or the command-line interface (CLI), install the unified Redis Iris software development kit (SDK) in your virtual environment.

    ```bash
    python -m pip install --upgrade redis-iris
    ```

    For the TypeScript update examples, install the Playbooks SDK in your project.

    ```bash
    npm install @redis-iris/agent-playbook@latest
    ```

1. Load the endpoint, playbook ID, and API key into your shell as shown in [Connect to the playbook](/content/develop/ai/context-engine/agent-playbooks/quickstart.md#connect-to-the-playbook). For the inbox and ADD examples, run the quickstart’s connection snippet for your client first.
1. If you’re proposing a skill, [prepare the sample skill package](/content/develop/ai/context-engine/agent-playbooks/manage-skills.md#prepare-a-skill-package). The CLI takes the skill directory. The SDK and cURL examples use its ZIP archive.

## Find proposals to review

A key with `read` permission can list, search, and inspect proposals. The inbox contains candidates awaiting review and any acceptance still in progress. Only open candidates can be edited.

When listing proposals with an SDK or cURL, follow the cursor until it is absent, even after an empty page. Keep the view and sort settings unchanged. Responses return `items` and `nextCursor` and don't include a total count. The CLI follows cursors automatically. Use `--page` for one page with `items` and `nextCursor`, then `--cursor` to continue.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-inbox" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

Search before submitting another candidate. Compare similar questions to decide whether they need the same answer. Proposal search covers open candidates, not trash, accepted proposals, or [published FAQs](/content/develop/ai/context-engine/agent-playbooks/retrieval.md#search).

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-search" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

To find updates, set `actionType` to `UPDATE` when listing or searching proposals. The CLI uses `--action-type update`.

## Create a proposal

Choose the example for the change you want to propose. Keep the proposal ID and revision for review.

### Add an FAQ

Write a question that makes sense on its own and an answer agents can reuse. Include intents for the task and attributes for its audience. The CLI defaults to ADD and takes a flat FAQ file in JavaScript Object Notation (JSON). Use `--source` to include a reference the reviewer can check against the [proposed answer](#review-an-faq-addition).

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-create" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

### Add a skill

Submit the complete archive in `content.payload.skillPackage.packageBase64`. The service validates the archive and returns the instructions and resource descriptors you’ll use to [review the skill](#review-skill-proposals). In the CLI, use `proposals create` with the skill directory and `--entry-type skill`.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-skill-create" description="" lang_filter="Python (Iris),cURL (Iris)" footer="hide" />}}

If the service rejects `skillPackage` with `/errors/unknown-request-member`, ask your administrator to check compatibility with your SDK.

### Update an existing entry

1. Choose the FAQ or skill you want to update. Set its ID and the version you edited.

    ```bash
    export PLAYBOOK_ENTRY_ID='<entry-id>'
    export PLAYBOOK_BASED_ON_VERSION=1
    ```

    This basis version records where you started. A newer draft can exist when you accept the proposal.

1. Prepare the complete replacement. Include all the intents, attributes, metadata, and files you want to retain. Omitted content is removed from the new version.

    For the CLI, set `PLAYBOOK_ENTRY_TYPE` to `faq` or `skill`. Point `PLAYBOOK_UPDATE_CANDIDATE` to a flat FAQ JSON file from `iris agent-playbooks faqs export` or to the complete skill directory.

    For Python, TypeScript, or cURL, save the authored content as `proposal-content.json`. Use a JSON object for Python `metadata` if you include it.

    **FAQ** — Include the question and answer.

    ```json
    {
      "intents": ["Check when to contact support about a refund"],
      "attributes": {"topic": "refund"},
      "payload": {
        "faq": {
          "question": "What should I send support about a missing refund?",
          "answer": "Send your order number and the date you requested the refund."
        }
      }
    }
    ```

    **Skill** — Encode the complete ZIP in the candidate file. The sample package includes the reply template you’ll inspect during review.

    ```bash
    jq -n --rawfile package <(base64 < refund-support-reply.zip | tr -d '\n') '{
      attributes: {topic: "refund"},
      payload: {skillPackage: {packageBase64: $package}}
    }' > proposal-content.json
    ```

1. Submit the candidate. In Python, pass `entry_id` and `based_on_version` to `propose_faq` or `propose_skill`. In the CLI, `--update` accepts an entry key or ID. If you omit `--based-on`, the CLI reads the latest version. Supply the ID and basis version to skip that lookup. Keep the basis version for [reviewing the update](#review-and-replace-the-candidate).

{{< clients-example set="iris_playbook_proposals_update" step="playbook-update-submit" description="" lang_filter="Python (Iris),TypeScript (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

### Handle an existing candidate

If creation or replacement returns HTTP 409 with type `/errors/proposal-already-exists`, read the proposal identified by `existingId`. In Python, use `error.data.existing_id` on `ConflictErrorResponseContent`. If the open candidate addresses the same need, [attach your observation](#attach-evidence) to it.

### Attach evidence

You can attach evidence to any open proposal. This example adds a policy excerpt to the FAQ. The cURL and CLI examples use `openssl` to generate an evidence ID.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-evidence" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

| HTTP/CLI field | Python argument or dictionary field | Purpose |
|:---------------|:------------------------------------|:--------|
| `evidenceId` | `evidence_id` | Required observation identifier: `evd_` followed by 32 lowercase hexadecimal characters. Reuse it for an exact retry. |
| `observedAt` | `observed_at` | Required time of the source observation. |
| `producer.name` | `producer["name"]` | Required application or agent name. |
| `producer.promptVersion` | `producer["prompt_version"]` | Optional prompt version. |
| `producer.commitSHA` | `producer["commit_sha"]` | Optional commit hash: 40 or 64 lowercase hexadecimal characters. |
| `source.kind` | `source["kind"]` | Required source label. |
| `source.reference` | `source["reference"]` | Optional JSON object locating the source. |
| `source.content` | `source["content"]` | Optional JSON object containing the observation or excerpt. |

Include a passage and a reference the reviewer can verify. The evidence count records observations. Redis Agent Playbooks does not verify their attribution.

Evidence is immutable. Retry the same ID and payload to receive `ALREADY_PRESENT`. New evidence returns `ADDED`. Reusing an ID with changed content returns a conflict. The original creation source does not increase `evidenceCount`. Attached evidence stays with the proposal after acceptance. See [proposal and evidence limits](/content/develop/ai/context-engine/agent-playbooks/limits.md#proposal-and-evidence-limits).

## Review and edit a candidate

Read the current candidate and its evidence. Check the sources, intended audience, and any sensitive details before accepting. In Python, use `playbook.client` to review, accept, and publish.

To edit a candidate, send the complete replacement with the proposal revision you reviewed (`expectedRevision` in HTTP or `expected_revision` in Python). Editing preserves the evidence. If the service returns HTTP 412, read and review the current revision before retrying.

### Review an FAQ addition

Read the proposed answer alongside its evidence.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-read" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

The refund policy says customers should keep card details private. Add that instruction to the answer and preserve the other fields.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-replace" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

### Review skill proposals

Read the proposed instructions and supporting files. Use the proposal ID, resource ID, and reviewed revision to retrieve each file before publication. This example verifies the reply template’s SHA-256 digest before displaying the text.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-skill-review" description="" lang_filter="Python (Iris),cURL (Iris)" footer="hide" />}}

Inspect scripts before running them. To replace a skill candidate, upload the complete ZIP with the intents, attributes, and metadata you want to retain.

### Review an update {#review-and-replace-the-candidate}

1. Use the [FAQ history](/content/develop/ai/context-engine/agent-playbooks/manage-faqs.md#list-entries-and-inspect-history) or [skill history](/content/develop/ai/context-engine/agent-playbooks/manage-skills.md#list-skills-and-inspect-history) to compare the candidate with its basis version, the latest draft, and the published version if one exists. Save the corrected content as `proposal-content-reviewed.json`. For the CLI, point `PLAYBOOK_UPDATE_REVISED` to the revised FAQ file or skill directory.
1. Replace the candidate with a key that has `write` permission. Keep the same action, entry ID, basis version, and entry kind. The CLI reads the target from the stored proposal.
1. Inspect the returned content and revision. For a skill, use Python, TypeScript, or cURL to read the revised files. The example checks the reply template against its digest.

{{< clients-example set="iris_playbook_proposals_update" step="playbook-update-review" description="" lang_filter="Python (Iris),TypeScript (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

## Accept and publish

1. Accept the proposal revision you reviewed. An ADD creates an entry. An UPDATE appends a version to the same entry, preserving its ID, key, and history. If someone deleted the target entry, acceptance fails.
1. Read the entry version identified by `result.versionCreated` and inspect its content. If the client doesn’t recognize the result type, inspect the receipt or upgrade the client before continuing.
1. With a key that has `publish` permission, publish the exact version you inspected. Until then, agents continue to see the previously published version, if any.

If you lose the acceptance response, retry with the same proposal ID and revision to recover the receipt. The receipt records what acceptance created. Read the entry before acting on a retried result because the entry may have changed or been deleted.

### Publish a new FAQ

Read the final answer and evidence.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-final-review" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

Accept that revision and inspect the unpublished FAQ.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-accept" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

Publish the reviewed FAQ version.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-publish" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

### Publish a new skill

Accept the reviewed revision. Check the receipt’s `entryKind` and inspect the returned skill version.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-skill-accept" description="" lang_filter="Python (Iris),cURL (Iris)" footer="hide" />}}

Publish the reviewed skill version.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-skill-publish" description="" lang_filter="Python (Iris),cURL (Iris)" footer="hide" />}}

### Publish an update {#accept-and-publish-the-new-version}

Accept the revision you reviewed and inspect the new version of the existing FAQ or skill.

{{< clients-example set="iris_playbook_proposals_update" step="playbook-update-accept" description="" lang_filter="Python (Iris),TypeScript (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

Publish that version using the entry kind from the receipt.

{{< clients-example set="iris_playbook_proposals_update" step="playbook-update-publish" description="" lang_filter="Python (Iris),TypeScript (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

## Dismiss, restore, or purge

If you decide against accepting an open proposal, dismiss it. This example dismisses the reviewed FAQ **before acceptance**, then restores it from trash. Restore a trashed candidate before editing it, attaching evidence, or accepting it.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-trash" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

Open proposals also expire. Check `inboxExpiresAt` and `purgeAt` for the deadlines. To permanently remove a trashed proposal, save any review records you need and purge it. See [review and retention limits](/content/develop/ai/context-engine/agent-playbooks/limits.md#proposal-and-evidence-limits).

### Inspect promotion history

The trash view includes dismissed, expired, and accepted proposals during retention. An accepted proposal (`PROMOTED`) cannot be restored or edited. Purging its record leaves the entry intact. A proposal undergoing acceptance (`PROMOTING`) remains in the inbox and cannot be edited or purged.

{{< clients-example set="iris_playbook_proposals" step="playbook-proposal-history" description="" lang_filter="Python (Iris),CLI (Iris),cURL (Iris)" footer="hide" />}}

To remove a sample you created, use the returned entry ID to [withdraw or delete the FAQ](/content/develop/ai/context-engine/agent-playbooks/manage-faqs.md#withdraw-or-delete-an-faq) or [withdraw or delete the skill](/content/develop/ai/context-engine/agent-playbooks/manage-skills.md#withdraw-or-delete-a-skill).

## Automate proposal generation

Choose how your application contributes suggestions:

- **Redis Agent Memory:** Derive reusable answers from recorded agent conversations through background extraction.
- **Proposal and evidence APIs:** Generate suggestions from your own sources and triggers, such as resolved support cases or evaluation findings.

Both paths feed the same review inbox. Background extraction proposes new FAQs or adds evidence to open candidates. To propose a skill or an update, use the proposal API.

### Extract FAQs from agent usage in Redis Agent Memory

1. [Record session events in Redis Agent Memory](/content/develop/ai/context-engine/agent-memory/developer-guide.md#build-context-for-each-agent-turn), including user questions and agent responses under the correct conversation identity. Retrieving playbook knowledge alone does not record an interaction.
1. Ask your administrator to [configure and enable extraction](/content/operate/iris/agent-playbook/manage-playbook.md#automatic-faq-extraction) for the source store and destination playbook. Proposal permissions alone do not enable it.
1. Let a representative conversation become idle, then [inspect the inbox](/content/develop/ai/context-engine/agent-playbooks/proposals.md#find-proposals-to-review) for suggestions and new evidence.

Each playbook can extract from one whole Redis Agent Memory store in the same tenant; selecting individual namespaces is not supported. Keep source conversations available for extraction and review. Later events in a completed conversation do not automatically trigger another extraction.

Not every conversation produces a proposal. It might still be active, contain no reusable answer, or support an existing FAQ or open candidate. Extraction can add evidence to an open proposal without replacing its answer. It never updates a published FAQ. See [extraction setup](/content/operate/iris/agent-playbook/manage-playbook.md#automatic-faq-extraction) and [operator troubleshooting](/content/operate/iris/agent-playbook/manage-playbook.md#troubleshoot-a-playbook) for timing and diagnosis.

### Review background extraction results

Open the proposal's source conversation or supporting quotes and check the generated answer against them. Extraction suggests reusable wording, which can differ from the conversation or reflect conflicting observations. Resolve those differences and remove conversation-specific details before following the [review and publication steps](/content/develop/ai/context-engine/agent-playbooks/proposals.md#review-and-edit-a-candidate).

### Generate proposals with the proposal and evidence APIs

Use the Python, cURL, or CLI examples in your application when you need custom sources or generation rules. Redis Agent Memory is optional for this path. Your application selects the source material and generates the suggested answer.

1. Extract a reusable question and answer from the source material, keeping a reference the reviewer can inspect.
1. Compare it with [published FAQs](/content/develop/ai/context-engine/agent-playbooks/retrieval.md#search) and [open proposals](/content/develop/ai/context-engine/agent-playbooks/proposals.md#find-proposals-to-review). Check the question, conditions, and audience, rather than relying on similarity scores alone.
1. [Attach evidence](/content/develop/ai/context-engine/agent-playbooks/proposals.md#attach-evidence) if an open candidate addresses the same need. A differing answer can help the reviewer; evidence does not edit the candidate.
1. [Create a proposal](/content/develop/ai/context-engine/agent-playbooks/proposals.md#create-a-proposal) if the answer covers a new need. Save its identifier and revision.
1. Route the candidate to a reviewer before accepting and publishing it.

Use a key with `propose` permission, which includes `read`. Keep review and publication permissions separate. Put source identifiers in `source.reference` and supporting material in `source.content`, using JSON objects appropriate to your source.

#### Handle retries and concurrent observations

Persist evidence identifiers and their original payloads before submission so a background job can follow the [exact-retry rules](/content/develop/ai/context-engine/agent-playbooks/proposals.md#attach-evidence). Do not generate another identifier on each retry.

Proposal creation is not idempotent: after an uncertain response, inspect the inbox before creating again. Follow [existing-candidate handling](/content/develop/ai/context-engine/agent-playbooks/proposals.md#handle-an-existing-candidate) for duplicate errors. Concurrent submissions can still produce equivalent candidates that need review.

Recheck the proposal if its state changes, and leave restoration or edits to an authorized reviewer. Check [proposal and evidence limits](/content/develop/ai/context-engine/agent-playbooks/limits.md#proposal-and-evidence-limits) and retain failed observations for investigation instead of retrying permanent validation errors.
