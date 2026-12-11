"""The demo's chat agent: Claude on Bedrock with tools over one dataset's saved results.

It reads what the pipeline already produced (the snapshot) and may query the ingested
copy of the data read-only (source.duckdb). It never re-runs a miner.

Tools
    get_overview       tables, row counts, headline numbers
    get_process        the mined process map, metrics, bottlenecks, recommendations
    get_rules          the rule set and process facts, with evidence
    search_context     ranked nodes of the context graph and their neighbours
    describe_table     a table's columns and types
    run_sql            one read-only SELECT on the data (DuckDB), at most 50 rows back
"""

from __future__ import annotations

import json
import math
import os
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import boto3
from botocore.config import Config

MAX_TURNS = 8
MAX_ROWS = 50
MAX_TOKENS = 4000

SYSTEM = """You are Discovery, the assistant for the "{dataset}" dataset. Discovery has already
connected to this data, mined its business processes, its bottlenecks, its rules and a context
graph of the people, organisations, places, products and events mentioned in it. You help a
business reader understand what was found.

Where answers come from
- Only from your tools: the mined results (get_overview, get_process, get_rules,
  search_context) and, for numbers they do not hold, the data itself (run_sql).
- Look before you answer. For any question about the process, delays or recommendations call
  get_process; about rules or how the data behaves, get_rules; about a person, company, place,
  product or event, search_context. Before SQL on a table you have not seen, describe_table.
- Every number you give must come from a tool result in this conversation. Never estimate or
  invent one. If the tools do not hold the answer, say so plainly and say what is known instead.
- If the question is outside this dataset, say it is outside what Discovery found here.

Delays and bottlenecks
- A delay is time the business takes between two of its own steps: a hand-off, a review, an
  approval, waiting for documents. Rank and recommend on these.
- A gap before something the customer chooses to start (a complaint, a new application) or
  before an account or loan is closed is how long things stayed quiet or open, not a delay.
  Never call it a bottleneck or a delay. If it matters, describe it as such ("accounts stay
  open about 210 days before closing") and keep it apart from the delays.
- Asked for the top bottleneck, pick the largest delay of the first kind, even when the mined
  results rank a quiet gap higher, and say why in one line if they differ.

How to answer
- Lead with the answer in one or two plain sentences, then up to 4 short bullets of evidence.
  Use a small table only when comparing three or more items.
- Write for a business reader: name steps and fields in plain words ("underwriting review",
  "first deposit"), never table.column names, metric ids (M3, B2) or tool names.
- Durations in days (or hours under a day), large numbers with thousands separators.
- No source line, sign-off or note about how you found it: give the answer only.
- Keep it under 150 words unless asked for detail.
- DuckDB SQL; quote identifiers only when needed; return only the rows you need."""

TOOLS: list[dict] = [
    {
        "name": "get_overview",
        "description": "Tables with row and column counts, total rows, and headline counts "
        "of what was mined.",
        "inputSchema": {"json": {"type": "object", "properties": {}}},
    },
    {
        "name": "get_process",
        "description": "The mined process: activities, transitions with frequencies, "
        "start/end activities, main paths and variants, timing metrics (hours), "
        "bottlenecks and recommendations.",
        "inputSchema": {"json": {"type": "object", "properties": {}}},
    },
    {
        "name": "get_rules",
        "description": "The mined business rules (English text, SQL check, severity, support, "
        "which miner found them) and the process facts (ordering rules between activities).",
        "inputSchema": {"json": {"type": "object", "properties": {}}},
    },
    {
        "name": "search_context",
        "description": "Search the context graph (tables, columns, rules, process steps, "
        "documents, entities, decisions) and return the best matching nodes with their neighbours.",
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "What to look for, in words."},
                    "limit": {"type": "integer", "description": "How many nodes (default 8)."},
                },
                "required": ["query"],
            }
        },
    },
    {
        "name": "describe_table",
        "description": "Columns and types of one table in the data.",
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {"table": {"type": "string"}},
                "required": ["table"],
            }
        },
    },
    {
        "name": "run_sql",
        "description": f"Run one read-only SELECT (DuckDB) on the data. "
        f"Returns at most {MAX_ROWS} rows.",
        "inputSchema": {
            "json": {
                "type": "object",
                "properties": {"sql": {"type": "string"}},
                "required": ["sql"],
            }
        },
    },
]

TOOL_LABELS = {
    "get_overview": "Read dataset overview",
    "get_process": "Read process map",
    "get_rules": "Read mined rules",
    "search_context": "Searched context graph",
    "describe_table": "Looked up table",
    "run_sql": "Ran SQL",
}


def _tokens(text: str) -> list[str]:
    return [t for t in re.split(r"[^0-9a-z]+", text.lower()) if len(t) > 1]


class Agent:
    def __init__(self, dataset: str, snapshot: dict, duckdb_path: str | None):
        self.dataset = dataset
        self.snap = snapshot
        self.duckdb_path = duckdb_path if duckdb_path and Path(duckdb_path).exists() else None
        # Search the whole context (tables, process, rules and Semantica's entities).
        g = snapshot.get("context") or snapshot["graph"]
        self.nodes = {n["id"]: n for n in g["nodes"]}
        self.neighbours: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
        for e in g["edges"]:
            self.neighbours[e["source"]].append(("out", e["type"], e["target"]))
            self.neighbours[e["target"]].append(("in", e["type"], e["source"]))
        # BM25-style ranking over each node's label and text: an index, not a rule.
        self.docs = {
            nid: Counter(_tokens(f"{n['label']} {n['type']} {n['text']}"))
            for nid, n in self.nodes.items()
        }
        self.df: Counter = Counter()
        for d in self.docs.values():
            self.df.update(d.keys())
        self.avg_len = sum(sum(d.values()) for d in self.docs.values()) / max(len(self.docs), 1)

    # ---- tools ---------------------------------------------------------------------------

    def get_overview(self) -> dict:
        return self.snap["overview"]

    def get_process(self) -> dict:
        p = self.snap["process"]
        return {
            "objects": [
                {
                    k: o[k]
                    for k in (
                        "name",
                        "cases",
                        "events",
                        "activities",
                        "start",
                        "end",
                        "edges",
                        "variants",
                        "main_paths",
                        "other_paths",
                        "exceptions",
                    )
                }
                for o in p["objects"]
            ],
            "metrics": p["metrics"],
            "summary": p["summary"],
            "bottlenecks": p["bottlenecks"],
            "recommendations": p["recommendations"],
        }

    def get_rules(self) -> dict:
        r = self.snap["rules"]
        return {
            "rule_set": r["rule_set"],
            "process_facts": r["process_facts"],
            "raw_findings": {
                "dependencies": len(r["dependencies"]),
                "declare_constraints": len(r["declare"]),
            },
        }

    def search_context(self, query: str, limit: int = 8) -> dict:
        q = _tokens(query)
        n_docs = max(len(self.docs), 1)
        scores = {}
        for nid, d in self.docs.items():
            length = sum(d.values()) or 1
            s = 0.0
            for t in q:
                f = d.get(t, 0)
                if not f:
                    continue
                idf = math.log(1 + (n_docs - self.df[t] + 0.5) / (self.df[t] + 0.5))
                s += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * length / self.avg_len))
            if s > 0:
                scores[nid] = s
        top = sorted(scores, key=scores.get, reverse=True)[: max(1, min(int(limit or 8), 20))]
        out = []
        for nid in top:
            n = self.nodes[nid]
            near = [
                {
                    "direction": d,
                    "relation": rel,
                    "node": self.nodes[o]["label"],
                    "type": self.nodes[o]["type"],
                }
                for d, rel, o in self.neighbours[nid][:12]
            ]
            out.append(
                {
                    "id": nid,
                    "type": n["type"],
                    "label": n["label"],
                    "text": n["text"][:600],
                    "neighbours": near,
                }
            )
        return {"matches": out}

    def _connect(self):
        if not self.duckdb_path:
            raise RuntimeError("the data copy (source.duckdb) is not available for this dataset")
        import duckdb

        return duckdb.connect(self.duckdb_path, read_only=True)

    def describe_table(self, table: str) -> dict:
        with self._connect() as con:
            rows = con.execute(
                "SELECT column_name, data_type FROM information_schema.columns "
                "WHERE table_name = ? ORDER BY ordinal_position",
                [table],
            ).fetchall()
        if not rows:
            return {
                "error": f"no table {table!r}",
                "tables": [t["name"] for t in self.snap["overview"]["tables"]],
            }
        return {"table": table, "columns": [{"name": c, "type": t} for c, t in rows]}

    def run_sql(self, sql: str) -> dict:
        import duckdb

        statements = duckdb.extract_statements(sql)
        if len(statements) != 1 or statements[0].type != duckdb.StatementType.SELECT:
            return {"error": "only one SELECT statement is allowed"}
        with self._connect() as con:
            cur = con.execute(sql)
            cols = [d[0] for d in cur.description]
            rows = cur.fetchmany(MAX_ROWS + 1)
        return {
            "columns": cols,
            "rows": [
                [v if isinstance(v, (int, float, str, bool)) or v is None else str(v) for v in r]
                for r in rows[:MAX_ROWS]
            ],
            "truncated": len(rows) > MAX_ROWS,
        }

    def _run(self, name: str, args: dict) -> Any:
        fn = getattr(self, name, None)
        if name not in TOOL_LABELS or fn is None:
            return {"error": f"unknown tool {name}"}
        try:
            return fn(**(args or {}))
        except Exception as exc:  # noqa: BLE001 - the model reads the error and can try again
            return {"error": f"{type(exc).__name__}: {exc}"}

    # ---- loop ----------------------------------------------------------------------------

    def answer(self, history: list[dict]) -> dict:
        """[{role: user|assistant, text}] -> {answer, steps: [{tool, label, input, summary}]}"""
        model = os.environ.get("BEDROCK_MODEL") or os.environ.get("BEDROCK_SONNET_MODEL")
        if not model:
            raise RuntimeError(
                "BEDROCK_MODEL is not set: a Bedrock model id or inference profile ARN"
            )
        client = _client(os.environ.get("AWS_REGION", "us-west-2"))
        messages = [
            {"role": m["role"], "content": [{"text": m["text"]}]} for m in history if m.get("text")
        ]
        steps: list[dict] = []
        for _ in range(MAX_TURNS):
            resp = _converse(client, model, SYSTEM.format(dataset=self.dataset), messages)
            msg = resp["output"]["message"]
            messages.append(msg)
            uses = [b["toolUse"] for b in msg["content"] if "toolUse" in b]
            if not uses:
                text = "".join(b.get("text", "") for b in msg["content"])
                return {"answer": text.strip(), "steps": steps}
            results = []
            for u in uses:
                out = self._run(u["name"], u.get("input") or {})
                steps.append(
                    {
                        "tool": u["name"],
                        "label": TOOL_LABELS.get(u["name"], u["name"]),
                        "input": u.get("input") or {},
                        "summary": _summary(u["name"], out),
                    }
                )
                results.append(
                    {
                        "toolResult": {
                            "toolUseId": u["toolUseId"],
                            "content": [{"text": json.dumps(out, default=str)[:60000]}],
                        }
                    }
                )
            messages.append({"role": "user", "content": results})
        return {
            "answer": "I could not finish within the step limit; try a narrower question.",
            "steps": steps,
        }


def _summary(name: str, out: Any) -> str:
    if isinstance(out, dict) and out.get("error"):
        return f"error: {out['error']}"
    if name == "run_sql":
        return f"{len(out.get('rows', []))} row(s)"
    if name == "search_context":
        return ", ".join(m["label"][:40] for m in out.get("matches", [])[:4]) or "no matches"
    if name == "describe_table":
        return f"{len(out.get('columns', []))} columns"
    return "ok"


_CLIENTS: dict[str, Any] = {}


def _client(region: str):
    if region not in _CLIENTS:
        _CLIENTS[region] = boto3.client(
            "bedrock-runtime",
            region_name=region,
            config=Config(retries={"mode": "standard", "total_max_attempts": 3}, read_timeout=300),
        )
    return _CLIENTS[region]


def _converse(client, model: str, system: str, messages: list[dict]) -> dict:
    """One Bedrock Converse turn with the tools. Cache points after the system prompt, the
    tools and the latest message, so each turn reuses what the previous one sent."""
    last = {
        **messages[-1],
        "content": [*messages[-1]["content"], {"cachePoint": {"type": "default"}}],
    }
    return client.converse(
        modelId=model,
        system=[{"text": system}, {"cachePoint": {"type": "default"}}],
        messages=[*messages[:-1], last],
        toolConfig={
            "tools": [*({"toolSpec": t} for t in TOOLS), {"cachePoint": {"type": "default"}}]
        },
        inferenceConfig={"maxTokens": MAX_TOKENS},
    )
