# Переводчик RU · EN · DE · ES на LangGraph

Курсовой проект по курсу [«Разработка LLM-приложений с LangGraph»](https://github.com/chernyatiev/llm_apps_course).

Веб-переводчик с двумя полями: пользователь вводит текст, выбирает языки (русский, английский, немецкий, испанский), а backend переводит его через граф LangGraph. Модель только предлагает перевод. Обычный код проверяет вход и результат, ограничивает число повторов и спрашивает подтверждение человека перед дорогим действием.

## Архитектура

```text
Браузер (React)  ──POST /api/translate──►  FastAPI  ──►  граф LangGraph  ──►  LLM (OpenAI-совместимый API)
```

- **frontend/** — React + Vite + Tailwind CSS: два поля, выбор языков, окно подтверждения.
- **backend/** — FastAPI + LangGraph: граф перевода (`graph.py`), вызов модели (`llm.py`), HTTP API (`app.py`).
- Модель — через любой OpenAI-совместимый API (`ChatOpenAI` с `base_url`, как в курсе). По умолчанию бесплатный Google Gemini (`gemini-flash-lite-latest`); Groq и OpenRouter — заменой трёх строк в `backend/.env`.
- Ключ API хранится только в `backend/.env`. Frontend его никогда не видит.

### Контракт API

```text
POST /api/translate          { "text": "...", "source": "auto" | "ru" | "en" | "de" | "es", "target": "ru" | "en" | "de" | "es" }
POST /api/translate/resume   { "thread_id": "...", "approved": true | false }

ответы:
  { "status": "done", "translation": "...", "detected_source": "ru" | "en" | "de" | "es" | "other" }
  { "status": "needs_confirmation", "thread_id": "...", "message": "..." }   ← длинный текст, граф ждёт человека
  { "status": "cancelled" }
ошибки:
  400 { "detail": "..." }  — вход не прошёл проверку (пусто, > 2000 символов, неизвестный язык, языки совпадают)
  404 { "detail": "..." }  — нет такого thread_id или он уже завершён
  502 { "detail": "..." }  — модель так и не дала нормальный перевод за 3 попытки
```

Swagger-документация: http://localhost:8000/docs

## Граф перевода

```mermaid
flowchart TD
    START([START]) --> validate[validate_input<br/>код: пусто, длина, языки, ru→ru]
    validate -- blocked --> END1([END: 400])
    validate -- длиннее 500 символов --> confirm[confirm<br/>interrupt: подтверждение человека]
    validate -- ок --> translate
    confirm -- нет --> END2([END: cancelled])
    confirm -- да --> translate[translate<br/>LLM, ответ в JSON]
    translate --> check[check_output<br/>код: не пусто, нужный язык, не слишком длинно]
    check -- плохо и попыток < 3 --> translate
    check -- ок --> END3([END: done])
    check -- лимит попыток --> END4([END: 502])
```

- **Модель только предлагает, код проверяет.** LLM работает в одном узле (`translate`), остальные узлы — обычный код.
- **Защита от prompt injection.** Текст пользователя передаётся модели внутри тегов `<text>…</text>` как данные. Системный промпт запрещает выполнять инструкции из текста. Если модель всё же «ответила» вместо перевода, `check_output` ловит слишком длинный ответ или ответ не на том языке.
- **Лимиты.** Не больше 3 попыток перевода (`MAX_ATTEMPTS`) и `recursion_limit=12` на весь граф.

Как граф закрывает домашнее задание занятия 7:

| Требование ДЗ | Где в проекте |
|---|---|
| Типизированное состояние | `TranslationState` (TypedDict) в `graph.py` |
| ≥ 3 узла: LLM, программная проверка, действие | `translate` (LLM), `validate_input` и `check_output` (проверки), `confirm` + выдача перевода (действие) |
| Условное ребро и явный лимит шагов | `check_output → translate`, `MAX_ATTEMPTS = 3`, `RECURSION_LIMIT = 12` |
| Checkpointer и `thread_id` | `InMemorySaver`, новый `thread_id` (uuid) на каждый перевод |
| `interrupt()` перед действием с последствиями | `confirm`: перевод длинного (дорогого) текста только после «Да» |
| Успешный, заблокированный, отклонённый сценарии без LLM | `backend/tests/test_graph.py` — 14 тестов на заглушке вместо модели |
| Схема графа и сравнение с ручной реализацией | схема выше, сравнение ниже |

### Сравнение: ручной граф (MiniGraph из занятия 4) и LangGraph

| | Ручная реализация | LangGraph |
|---|---|---|
| Объём кода | свой цикл обхода, хранение состояния, пауза и продолжение — всё пишем сами | узлы и рёбра объявляются, обход и состояние берёт на себя `StateGraph` |
| Пауза для человека | нужно самим сохранять, где остановились, и восстанавливать | `interrupt()` + checkpointer + `Command(resume=...)` |
| Наблюдаемость | только то, что сами залогировали | `get_state(thread_id)` показывает состояние и следующий шаг, есть streaming |
| Стоимость | одинаковая: платим только за вызовы модели | одинаковая; лимит попыток и проверка входа экономят вызовы |
| Риск | легко ошибиться в цикле и уйти в бесконечные повторы | `recursion_limit` гарантированно остановит граф |
| Минусы | — | ещё одна зависимость и своя терминология (state, reducers, checkpointer) |

## Запуск

### Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # впишите LLM_API_KEY (ключ Gemini: https://aistudio.google.com/apikey)
python -m pytest -v             # тесты без модели
uvicorn app:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
echo VITE_USE_MOCK=false > .env  # без этой строки работает заглушка без backend
npm run dev                      # в PowerShell, если скрипты запрещены: npm.cmd run dev
```

Откройте http://localhost:5173.

## Правила для команды

- Ключи API — только в `.env`. Никогда не коммитим их в репозиторий.
- Новую работу ведём в отдельной ветке (`feature/...`) и вливаем в `main` через Pull Request.
- Перед пушем проверяем, что frontend собирается: `npm run build`.
