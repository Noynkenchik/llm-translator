"""HTTP-слой: FastAPI принимает запрос от frontend и запускает граф.

Запуск: uvicorn app:app --reload --port 8000
Документация API (Swagger) сама появится на http://localhost:8000/docs
"""

import os
import uuid
from typing import Literal

from fastapi import FastAPI, HTTPException
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import BaseModel

import llm
from graph import RECURSION_LIMIT, build_graph

app = FastAPI(title="LLM Translator API")

# Состояние графов хранится в памяти процесса: после перезапуска сервера незавершённые запросы теряются.
checkpointer = InMemorySaver()
# Вызываем llm.translate_with_llm через модуль, чтобы в тестах его можно было подменить заглушкой.
graph = build_graph(lambda text, source, target: llm.translate_with_llm(text, source, target), checkpointer)


class TranslateRequest(BaseModel):
    text: str
    source: Literal["auto", "ru", "en", "de", "es"] = "auto"
    target: Literal["ru", "en", "de", "es"]


class ResumeRequest(BaseModel):
    thread_id: str
    approved: bool


def run_graph(graph_input, thread_id: str) -> dict:
    """Запускает или продолжает граф и превращает итоговое состояние в ответ API."""
    config = {"configurable": {"thread_id": thread_id}, "recursion_limit": RECURSION_LIMIT}
    result = graph.invoke(graph_input, config)

    interrupts = result.get("__interrupt__")
    if interrupts:  # граф на паузе и ждёт человека
        return {"status": "needs_confirmation", "thread_id": thread_id, "message": interrupts[0].value["question"]}

    status = result.get("status")
    if status == "done":
        return {
            "status": "done",
            "translation": result["translation"],
            "detected_source": result.get("detected_source") or result["source"],
        }
    if status == "cancelled":
        return {"status": "cancelled"}
    if status == "blocked":
        raise HTTPException(status_code=400, detail=result.get("error") or "Запрос отклонён")
    raise HTTPException(status_code=502, detail=result.get("error") or "Не удалось перевести")


@app.get("/api/health")
def health():
    return {"ok": True, "model": os.getenv("LLM_MODEL", "gemini-flash-lite-latest")}


@app.post("/api/translate")
def translate(req: TranslateRequest):
    thread_id = str(uuid.uuid4())  # отдельный поток (thread_id) на каждый перевод
    return run_graph({"text": req.text, "source": req.source, "target": req.target}, thread_id)


@app.post("/api/translate/resume")
def resume(req: ResumeRequest):
    snapshot = graph.get_state({"configurable": {"thread_id": req.thread_id}})
    if not snapshot.next:  # такого потока нет или он уже завершён
        raise HTTPException(status_code=404, detail="Запрос на подтверждение не найден или устарел")
    return run_graph(Command(resume=req.approved), req.thread_id)
