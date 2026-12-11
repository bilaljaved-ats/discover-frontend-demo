# Discover frontend demo

A demo of what Ascend Discovery looks like to a user: one dataset, its mined
process map, its business rules, the context graph Semantica builds from the
data, and an assistant that answers questions about it.

Nothing is computed when the page loads. Discovery runs once, the snapshot in
`data/<dataset>/snapshot.json` holds its result, and the UI shows that saved
result on every refresh. Only the chat calls a model.

## Run it

```bash
uv sync
cp .env.example .env              # fill in AWS_PROFILE and BEDROCK_MODEL
aws sso login --profile <profile> # only the chat needs this
uv run python -m app.server       # http://127.0.0.1:8600
```

No build step: React, Cytoscape and the other libraries are vendored in
`app/web/vendor/`.

## The datasets

Each one is already run and packaged in `data/`, so nobody has to run Discovery again
to see it. `DEMO_DATASET` in `.env` picks the one the page opens on.

| Dataset | Source | What it shows |
|---|---|---|
| `bank` | `sample_data/bank.sqlite`, **synthetic**: a made-up retail bank, 12 tables, ~1M rows | loan applications, identity checks, accounts, cards, repayments and complaints; 40 rules; a large context graph from the complaint and review notes |
| `harp` | the `harp` database on the team RDS (mortgage data) | loan endings (paid off, foreclosure, sale) and monthly reporting |
| `lendingclub_subset` | the `lendingclub_subset` database on the team RDS | loans from issue to last payment |

`bank` is generated, not real: `python sample_data/make_bank.py` rebuilds the same
database (fixed seed) in about 20 seconds. Every name in it is invented.

## The tabs

| Tab | Shows |
|---|---|
| Overview | headline numbers, the happy path, variants, bottlenecks, rules, context graph, the tables |
| Process map | the mined process (PM4Py) and its variants |
| Optimization | bottlenecks and recommendations |
| Rules | the rule set, process facts, and the raw findings (Desbordante, Declare4Py) |
| Context graph | what Semantica built from the data: entities, events and the ontology |
| Ask Discovery | Claude on Bedrock with tools over the snapshot and the data |

## The assistant

`app/agent.py` is a Bedrock Converse tool loop. Its tools read the snapshot
(overview, process, rules, a ranked search of the whole context) and run one
read-only `SELECT` at a time on `data/<dataset>/source.duckdb` (at most 50 rows
back). That file is the ingested data, committed with each dataset so the chat
can query it; without it the chat still works, only without SQL. Answers come
only from those tools; the prompt is `SYSTEM` in `app/agent.py`.

## A new dataset

Run the Semantica pipeline in ascend-discovery first (`make discover-semantica`),
then package its output:

```bash
uv run python -m app.build_snapshot --dataset <name> --runs ../ascend-discovery/out/semantica
# --name <shown name>  --focus <object type the process map opens on>
```

This writes `data/<name>/snapshot.json` and copies `source.duckdb` beside it.
Restart the server to pick it up.

## Layout

```
app/
  server.py          FastAPI: /api/snapshot, /api/chat, and the page
  agent.py           the chat assistant and its tools
  build_snapshot.py  packages one Discovery run into data/<dataset>/
  web/               index.html, app.js (React + htm, no build), styles.css, vendor/, assets/
data/<dataset>/      snapshot.json, meta.json, source.duckdb (the data the chat queries)
sample_data/         make_bank.py (builds the synthetic bank.sqlite, gitignored)
```
