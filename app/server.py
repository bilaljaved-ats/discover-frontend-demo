"""The demo's server: serves the saved snapshot, the chat agent, and the web page.

    python -m app.server            # http://localhost:8600
    DEMO_PORT=8700 python -m app.server

Every page load reads data/<dataset>/snapshot.json (built once by
app/build_snapshot.py); nothing is recomputed. Only /api/chat calls a model.
"""

from __future__ import annotations

import json
import os
from functools import cache
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "data"
WEB = HERE / "web"

load_dotenv(HERE.parent / ".env")

app = FastAPI(title="Ascend Discovery demo")


def datasets() -> list[str]:
    """Every packaged dataset; DEMO_DATASET (if set) first, so the page opens on it."""
    names = sorted(p.parent.name for p in DATA.glob("*/snapshot.json"))
    first = os.environ.get("DEMO_DATASET")
    return sorted(names, key=lambda n: n != first) if first in names else names


@cache
def snapshot(dataset: str) -> dict:
    path = DATA / dataset / "snapshot.json"
    if dataset not in datasets():
        raise HTTPException(404, f"no snapshot for {dataset!r}")
    return json.loads(path.read_text(encoding="utf-8"))


@cache
def agent(dataset: str):
    try:  # python -m app.server
        from app.agent import Agent
    except ModuleNotFoundError:  # python app/server.py
        from agent import Agent

    meta = json.loads((DATA / dataset / "meta.json").read_text(encoding="utf-8"))
    db = meta.get("duckdb")
    return Agent(dataset, snapshot(dataset), str(DATA / dataset / db) if db else None)


@app.get("/api/datasets")
def list_datasets() -> dict:
    return {"datasets": datasets()}


@app.get("/api/snapshot/{dataset}")
def get_snapshot(dataset: str) -> dict:
    return snapshot(dataset)


class Turn(BaseModel):
    role: str
    text: str


class ChatRequest(BaseModel):
    dataset: str
    messages: list[Turn]


@app.post("/api/chat")
def chat(req: ChatRequest) -> dict:
    history = [t.model_dump() for t in req.messages if t.role in ("user", "assistant")][-12:]
    if not history or history[-1]["role"] != "user":
        raise HTTPException(400, "the last message must be the user's")
    try:
        return agent(req.dataset).answer(history)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - shown to the user as a chat reply
        from botocore.exceptions import NoCredentialsError, SSOError, TokenRetrievalError

        hint = ""
        if isinstance(exc, (NoCredentialsError, SSOError, TokenRetrievalError)):
            hint = " The AWS session has expired: run `aws sso login` and ask again."
        answer = f"The assistant is unavailable right now ({type(exc).__name__}).{hint}"
        return {"answer": answer, "steps": [], "error": True}


app.mount("/vendor", StaticFiles(directory=WEB / "vendor"), name="vendor")


@app.get("/{path:path}")
def web(path: str):
    target = (WEB / path).resolve()
    # The page changes while the demo is developed: never let a browser keep an old copy.
    fresh = {"Cache-Control": "no-cache"}
    if path and target.is_file() and WEB in target.parents:
        return FileResponse(target, headers=fresh)
    if Path(path).suffix:  # a missing file, not a page
        raise HTTPException(404)
    return FileResponse(WEB / "index.html", headers=fresh)


def main() -> None:
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("DEMO_PORT", "8600")))


if __name__ == "__main__":
    main()
