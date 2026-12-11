"""Package one finished Semantica run into the demo's snapshot: computed once, read on every load.

    python -m app.build_snapshot --dataset lendingclub_subset --runs ../ascend-discovery/out/semantica

Reads <runs>/<dataset>/ (written by ascend-discovery's `make discover-semantica`) and writes
data/<dataset>/snapshot.json with four parts the UI shows as they are:

    overview   tables, rows, run timings, headline counts
    process    the mined process map (pm4py directly-follows graph), metrics,
               bottlenecks and recommendations (process optimization)
    rules      the IR rule set, the process facts, and the raw findings behind them
               (Desbordante dependencies, Declare4Py constraints)
    graph      what Semantica built from the data: entities, events, ontology
    context    the whole exported graph, searched by the chat agent

Nothing here runs a miner or a model: a new dataset is a new pipeline run, then this.
"""

from __future__ import annotations

import argparse
import ast
import csv
import json
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNS = Path(
    os.environ.get("DISCOVERY_RUNS", ROOT.parent / "ascend-discovery" / "out" / "semantica")
)
DATA = ROOT / "data"

csv.field_size_limit(min(sys.maxsize, 2**31 - 1))


def _load(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def _first(run: Path, *candidates: str):
    for c in candidates:
        found = _load(run / c)
        if found is not None:
            return found
    return None


def overview(run: Path, report: dict) -> dict:
    steps = report.get("steps") or {}
    ingest = steps.get("ingest") or {}
    tables = [
        {"name": name, "rows": t.get("rows"), "columns": t.get("columns")}
        for name, t in (ingest.get("tables") or {}).items()
    ]
    tables.sort(key=lambda t: -(t["rows"] or 0))
    structure = _load(run / "structure" / "structure.json") or {}
    for t in tables:
        st = (structure.get("tables") or {}).get(t["name"]) or {}
        cols = list((st.get("columns") or {}).values())
        if cols:
            nulls = [c.get("null_share") or 0.0 for c in cols]
            t["completeness"] = round(1 - sum(nulls) / len(nulls), 4)
            t["complete_columns"] = sum(1 for n in nulls if n == 0)
        t["primary_key"] = st.get("primary_key") or []
    links = [
        {
            "child": lk.get("child_table"),
            "child_columns": lk.get("child_columns") or [],
            "parent": lk.get("parent_table"),
            "parent_columns": lk.get("parent_columns") or [],
            "source": lk.get("source") or lk.get("status"),
        }
        for lk in structure.get("links") or []
    ]
    return {
        "dataset": report.get("dataset") or run.name,
        "source": ingest.get("source"),
        "tables": tables,
        "links": links,
        "total_rows": sum(t["rows"] or 0 for t in tables),
        "total_columns": sum(t["columns"] or 0 for t in tables),
        "steps": {k: v.get("seconds") for k, v in steps.items() if isinstance(v, dict)},
        "total_seconds": round(
            sum(v.get("seconds") or 0 for v in steps.values() if isinstance(v, dict)), 1
        ),
    }


HUB_EVENTS_PER_CASE = 500  # a "journey" this long is a hub everything links to (a branch, a clerk)


def process(run: Path, focus: str | None = None) -> dict:
    pm = _first(run, "pm4py/with_dedupe.json", "pm4py/without_dedupe.json") or {}
    facts = (_load(run / "ir" / "process_facts.json") or {}).get("object_types") or {}
    po = _load(run / "_work" / "process_optimization" / "process_optimization.json") or {}
    metrics = (
        _load(run / "_work" / "process_optimization" / "process_metrics.json")
        or po.get("metrics")
        or []
    )
    objects = []
    for name, log in pm.items():
        if not isinstance(log, dict) or "dfg_edges" not in log:
            continue
        of = facts.get(name) or {}
        objects.append(
            {
                "name": name,
                "cases": log.get("num_cases"),
                "events": log.get("num_events"),
                "activities": log.get("num_activities"),
                "source_tables": log.get("source_tables") or [],
                "start": log.get("start_activities") or {},
                "end": log.get("end_activities") or {},
                "edges": log.get("dfg_edges") or [],
                "variants": (log.get("variants") or [])[:12],
                "steps": of.get("steps") or {},
                "main_paths": (of.get("paths") or {}).get("main") or [],
                "other_paths": (of.get("paths") or {}).get("other") or {},
                "exceptions": of.get("exceptions") or [],
            }
        )
    # Hubs are not journeys: a branch "goes through" every customer's step. Leave them out.
    objects = [o for o in objects if (o["events"] or 0) <= HUB_EVENTS_PER_CASE * max(1, o["cases"] or 0)]
    objects.sort(key=lambda o: (o["name"] != focus, -(o["cases"] or 0)))
    return {
        "objects": objects,
        "metrics": metrics,
        "summary": po.get("summary"),
        "bottlenecks": po.get("bottlenecks") or [],
        "recommendations": po.get("recommendations") or [],
    }


def rules(run: Path) -> dict:
    ir = _load(run / "ir" / "ir.json") or {}
    rule_set = (ir.get("rule_set") or {}).get("rules") or []
    facts = []
    for name, of in (
        (_load(run / "ir" / "process_facts.json") or {}).get("object_types") or {}
    ).items():
        for f in of.get("facts") or []:
            facts.append({**f, "object_type": name})
    des = _first(run, "desbordante/with_dedupe.json", "desbordante/without_dedupe.json") or {}
    dependencies, unique = [], []
    for table, t in (des.get("tables") or {}).items():
        for fd in t.get("fds") or []:
            dependencies.append(
                {
                    "table": table,
                    "lhs": fd.get("lhs") or [],
                    "rhs": fd.get("rhs"),
                    "error": fd.get("error"),
                }
            )
        for u in t.get("uccs") or []:
            unique.append({"table": table, "columns": u})
    dec = _first(run, "declare4py/with_dedupe.json", "declare4py/without_dedupe.json") or {}
    constraints = []
    for name, d in dec.items():
        for c in (d or {}).get("raw_constraints") or []:
            constraints.append({"object_type": name, "constraint": c.split("|")[0].strip()})
    return {
        "rule_set": rule_set,
        "process_facts": facts,
        "dependencies": dependencies,
        "unique_columns": unique,
        "declare": constraints,
        "engines": {
            "desbordante": {"seconds": des.get("seconds"), "max_error": des.get("max_fd_error")},
        },
    }


def _props(raw: str) -> dict:
    if not raw:
        return {}
    for parse in (json.loads, ast.literal_eval):
        try:
            value = parse(raw)
            return value if isinstance(value, dict) else {}
        except (ValueError, SyntaxError):
            continue
    return {}


def graph(run: Path) -> dict:
    nodes, edges = [], []
    ents = run / "export" / "graph_entities.csv"
    rels = run / "export" / "graph_relationships.csv"
    if ents.exists():
        with ents.open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                props = _props(row.get("properties") or "")
                nodes.append(
                    {
                        "id": row["id"],
                        "label": row.get("name") or row["id"],
                        "type": row.get("type") or "Node",
                        "text": props.get("text") or "",
                    }
                )
    ids = {n["id"] for n in nodes}
    if rels.exists():
        with rels.open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                if row["source"] in ids and row["target"] in ids:
                    edges.append(
                        {
                            "source": row["source"],
                            "target": row["target"],
                            "type": row.get("type") or "",
                        }
                    )
    return {"nodes": nodes, "edges": edges}


# What Semantica itself builds from the data: the entities and events its
# extractors read out of the text, the ontology classes it induces, and the
# links between them. Tables, columns, process and rules are left out.
SEMANTICA_TYPES = ("Entity", "Event", "OntologyClass")


def semantica_graph(full: dict) -> dict:
    nodes = [dict(n) for n in full["nodes"] if n["type"] in SEMANTICA_TYPES]
    ids = {n["id"] for n in nodes}
    edges = [e for e in full["edges"] if e["source"] in ids and e["target"] in ids]
    by_id = {n["id"]: n for n in nodes}
    # An entity's kind is the ontology class Semantica filed it under.
    for e in edges:
        if e["type"] == "INSTANCE_OF" and by_id[e["target"]]["type"] == "OntologyClass":
            by_id[e["source"]]["kind"] = by_id[e["target"]]["label"]
    return {"nodes": nodes, "edges": edges}


def merge(*graphs: dict) -> dict:
    """One graph from several runs' exports (the database's and its documents'), each node once."""
    nodes, seen, edges, pairs = [], set(), [], set()
    for g in graphs:
        for n in g["nodes"]:
            if n["id"] not in seen:
                seen.add(n["id"])
                nodes.append(n)
        for e in g["edges"]:
            key = (e["source"], e["target"], e["type"])
            if key not in pairs:
                pairs.add(key)
                edges.append(e)
    return {"nodes": nodes, "edges": edges}


def documents(run: Path) -> list[dict]:
    """The documents a Semantica documents run read: name and how many chunks it became."""
    out = []
    for n in graph(run)["nodes"]:
        if n["type"] == "Document":
            out.append({"id": n["id"], "name": n["label"]})
    return out


def build(
    dataset: str, runs: Path = RUNS, docs: list[str] | None = None, name: str | None = None,
    focus: str | None = None,
) -> Path:
    run = Path(runs) / dataset
    report = _load(run / "run_report.json")
    if not report:
        raise SystemExit(f"no finished run at {run} - run `make discover-semantica` for it first")
    snap = {
        "overview": overview(run, report),
        "process": process(run, focus),
        "rules": rules(run),
        "context": merge(graph(run), *(graph(Path(runs) / d) for d in docs or [])),
    }
    snap["overview"]["documents"] = [x for d in docs or [] for x in documents(Path(runs) / d)]
    snap["graph"] = semantica_graph(snap["context"])
    ov = snap["overview"]
    ov["counts"] = {
        "rules": len(snap["rules"]["rule_set"]),
        "process_facts": len(snap["rules"]["process_facts"]),
        "raw_findings": len(snap["rules"]["dependencies"]) + len(snap["rules"]["declare"]),
        "activities": sum(o["activities"] or 0 for o in snap["process"]["objects"]),
        "nodes": len(snap["graph"]["nodes"]),
        "edges": len(snap["graph"]["edges"]),
        "entities": sum(n["type"] == "Entity" for n in snap["graph"]["nodes"]),
        "events": sum(n["type"] == "Event" for n in snap["graph"]["nodes"]),
        "classes": sum(n["type"] == "OntologyClass" for n in snap["graph"]["nodes"]),
        "bottlenecks": len(snap["process"]["bottlenecks"]),
    }
    out = DATA / (name or dataset)
    out.mkdir(parents=True, exist_ok=True)
    (out / "snapshot.json").write_text(json.dumps(snap, default=str), encoding="utf-8")
    # The chat's SQL tool reads a local copy of the ingested data (gitignored: too big).
    meta = {"dataset": name or dataset, "duckdb": None}
    if (run / "source.duckdb").exists():
        shutil.copy2(run / "source.duckdb", out / "source.duckdb")
        meta["duckdb"] = "source.duckdb"
    (out / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return out / "snapshot.json"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dataset", default="lendingclub_subset")
    ap.add_argument("--runs", default=str(RUNS), help="ascend-discovery's out/semantica folder")
    ap.add_argument(
        "--docs", action="append", default=[], help="a Semantica documents run to merge in"
    )
    ap.add_argument("--name", default=None, help="what the UI calls it (default: the dataset)")
    ap.add_argument("--focus", default=None, help="the process (object type) the page opens on")
    args = ap.parse_args()
    path = build(args.dataset, Path(args.runs), args.docs, args.name, args.focus)
    print(f"wrote {path} ({path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
