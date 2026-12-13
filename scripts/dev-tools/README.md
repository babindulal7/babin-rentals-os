# scripts/dev-tools/

Local helper scripts for the developer's own machine. **None of them is part of a gate,
a workflow, a `package.json` command or the app.** Skipping this folder loses nothing.

## ollama/

Four scripts that send prompts to a local [Ollama](https://ollama.com) server and print what
a local language model says. They are for getting a quick second opinion while reviewing,
not for deciding anything: a model answer is not evidence, and no ruling or status in this
repository rests on one.

| File | What it does |
|---|---|
| `ollama-gemma-audit.mjs` | Sends the model one prompt per domain (the prompts are written inside the script; the file names it lists are labels, the script does not read those files) and **writes** a Markdown report to `docs/audits/2026-09/OLLAMA_GEMMA_AUDIT_REPORT.md` (overwriting it if it exists). |
| `ollama-gemma-ui-ux.mjs` | Asks the model for a UI/UX review of the product. Prints to the terminal. |
| `ollama-gemma-ui-ux-top5.mjs` | Same idea, asks for the top five UI/UX improvements. Prints to the terminal. |
| `ollama-gemma-ui-ux-bullets.mjs` | Same idea, asks for a five-point checklist (2 to 3 sentences each). Prints to the terminal. |

How they connect (read from the files): plain HTTP to `127.0.0.1:11434` (Ollama's default
port), using the model name `gemma4:26b`. They need Ollama running with that model pulled,
and they send only the prompt text written in the script to that local server.

Run from the repository root, for example `node scripts/dev-tools/ollama/ollama-gemma-ui-ux.mjs`,
because `ollama-gemma-audit.mjs` resolves its report path relative to the current directory.

Back to the index: [`../../README.md`](../../README.md).
