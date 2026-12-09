"""Граф перевода на LangGraph.

START → validate_input ─(blocked)→ END
                      ├─(длинный текст)→ confirm ─(нет)→ END
                      │                         └─(да)─┐
                      └────────────────────────────────→ translate → check_output ─(retry)→ translate
                                                                                  └─(done / error)→ END

Модель работает только в узле translate. Остальные узлы — обычный код:
он проверяет вход, спрашивает человека и проверяет результат.
"""

import re
from typing import Callable, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

LANGS = ("ru", "en", "de", "es")
MAX_CHARS = 2000       # больше — блокируем
CONFIRM_CHARS = 500    # больше — спрашиваем подтверждение (длинный текст = дороже)
MAX_ATTEMPTS = 3       # 1 попытка + не больше 2 повторов
RECURSION_LIMIT = 12   # общий предохранитель LangGraph от бесконечного цикла

# translate_fn(text, source, target) -> {"detected_source": ..., "translation": ...}
TranslateFn = Callable[[str, str, str], dict]


class TranslationState(TypedDict, total=False):
    text: str
    source: str            # "auto" | "ru" | "en" | "de" | "es"
    target: str            # "ru" | "en" | "de" | "es"
    detected_source: str
    translation: str
    attempts: int
    status: str            # ok | blocked | cancelled | retry | done | error
    error: str


# ---------- Узлы ----------

def validate_input(state: TranslationState) -> dict:
    """Программная проверка входа. Ошибки здесь даже не доходят до модели — и не стоят денег."""
    text = state.get("text", "")
    if not text.strip():
        return {"status": "blocked", "error": "Пустой текст"}
    if len(text) > MAX_CHARS:
        return {"status": "blocked", "error": f"Текст длиннее {MAX_CHARS} символов"}
    if state.get("source") not in ("auto", *LANGS):
        return {"status": "blocked", "error": "Неизвестный исходный язык"}
    if state.get("target") not in LANGS:
        return {"status": "blocked", "error": "Неизвестный язык перевода"}
    if state["source"] == state["target"]:
        return {"status": "blocked", "error": "Язык оригинала и язык перевода совпадают"}
    return {"status": "ok", "attempts": 0, "error": ""}


def confirm(state: TranslationState) -> dict:
    """Human-in-the-loop: граф ставится на паузу, пока человек не ответит «да» или «нет»."""
    approved = interrupt({
        "question": f"Текст длинный ({len(state['text'])} символов), перевод будет дороже. Перевести?",
    })
    if not approved:
        return {"status": "cancelled"}
    return {"status": "ok"}


def make_translate_node(translate_fn: TranslateFn):
    def translate(state: TranslationState) -> dict:
        """Единственный узел с LLM."""
        attempts = state.get("attempts", 0) + 1
        try:
            result = translate_fn(state["text"], state["source"], state["target"])
            return {
                "attempts": attempts,
                "translation": (result.get("translation") or "").strip(),
                "detected_source": result.get("detected_source", ""),
                "error": "",
            }
        except Exception as exc:  # сеть, лимиты, кривой JSON — решает check_output
            return {"attempts": attempts, "translation": "", "error": f"Ошибка модели: {exc}"}

    return translate


def find_problem(state: TranslationState) -> str:
    """Проверка результата обычным кодом. Возвращает текст проблемы или пустую строку."""
    if state.get("error"):
        return state["error"]
    translation = state.get("translation", "")
    if not translation:
        return "Модель вернула пустой перевод"

    text = state["text"]
    if len(translation) > 3 * len(text) + 50:
        return "Перевод подозрительно длинный — похоже, модель отвечала, а не переводила"

    letters = re.findall(r"[^\W\d_]", translation)
    if letters:
        cyrillic = sum(1 for ch in letters if "а" <= ch.lower() <= "я" or ch.lower() == "ё") / len(letters)
        if state["target"] == "ru" and cyrillic < 0.5:
            return "Перевод не на русском"
        if state["target"] != "ru" and cyrillic > 0.3:
            return "Перевод не на нужном языке"
    return ""


def check_output(state: TranslationState) -> dict:
    problem = find_problem(state)
    if not problem:
        return {"status": "done", "error": ""}
    if state.get("attempts", 0) < MAX_ATTEMPTS:
        return {"status": "retry", "error": problem}
    return {"status": "error", "error": problem}


# ---------- Условные рёбра ----------

def route_after_validate(state: TranslationState) -> str:
    if state["status"] == "blocked":
        return END
    if len(state["text"]) > CONFIRM_CHARS:
        return "confirm"
    return "translate"


def route_after_confirm(state: TranslationState) -> str:
    return END if state["status"] == "cancelled" else "translate"


def route_after_check(state: TranslationState) -> str:
    return "translate" if state["status"] == "retry" else END


# ---------- Сборка ----------

def build_graph(translate_fn: TranslateFn, checkpointer):
    builder = StateGraph(TranslationState)
    builder.add_node("validate_input", validate_input)
    builder.add_node("confirm", confirm)
    builder.add_node("translate", make_translate_node(translate_fn))
    builder.add_node("check_output", check_output)

    builder.add_edge(START, "validate_input")
    builder.add_conditional_edges("validate_input", route_after_validate, ["confirm", "translate", END])
    builder.add_conditional_edges("confirm", route_after_confirm, ["translate", END])
    builder.add_edge("translate", "check_output")
    builder.add_conditional_edges("check_output", route_after_check, ["translate", END])

    # checkpointer хранит состояние каждого thread_id — без него interrupt() не сможет продолжить граф
    return builder.compile(checkpointer=checkpointer)
