# Переводчик RU · EN · DE на LangGraph

Курсовой проект по курсу [«Разработка LLM-приложений с LangGraph»](https://github.com/chernyatiev/llm_apps_course).

Веб-переводчик с двумя полями: пользователь вводит текст, выбирает языки (русский, английский, немецкий), а backend переводит его через граф LangGraph. Модель только предлагает перевод. Обычный код проверяет вход и результат, ограничивает число повторов и спрашивает подтверждение человека перед дорогим действием.

## Архитектура

```text
Браузер (React)  ──POST /api/translate──►  FastAPI  ──►  граф LangGraph  ──►  LLM (OpenAI-совместимый API)
```

- **frontend/** — React + Vite: интерфейс, два поля, выбор языков. Готов, сейчас работает на заглушке.
- **backend/** — FastAPI + LangGraph: граф перевода. В разработке.
- Ключ API хранится только в `backend/.env`. Frontend его никогда не видит.

### Контракт API

```text
POST /api/translate
запрос:  { "text": "...", "source": "auto" | "ru" | "en" | "de", "target": "ru" | "en" | "de" }
ответ:   { "translation": "...", "detected_source": "ru" | "en" | "de" }
ошибка:  HTTP 4xx/5xx и { "detail": "текст ошибки" }
```

## Граф перевода (план)

```mermaid
flowchart TD
    START([START]) --> validate[validate_input<br/>код: пустой текст, длина, языки, инъекции]
    validate -- заблокировано --> END1([END: отказ])
    validate -- ок --> detect[detect_language<br/>код или LLM]
    detect --> gate{длинный текст?}
    gate -- да --> confirm[interrupt: подтверждение человека]
    confirm -- отклонено --> END2([END: отменено])
    confirm -- подтверждено --> translate
    gate -- нет --> translate[translate<br/>LLM, structured output]
    translate --> check[check_output<br/>код: не пусто, нужный язык]
    check -- плохо и попыток < 2 --> translate
    check -- ок или лимит --> END3([END: перевод])
```

Как граф закрывает домашнее задание занятия 7:

| Требование ДЗ | Где в проекте |
|---|---|
| Типизированное состояние | `TranslationState` (TypedDict) |
| ≥ 3 узла: LLM, программная проверка, действие | `translate`, `validate_input` / `check_output`, выдача перевода |
| Условное ребро и явный лимит шагов | `check_output → translate`, не больше 2 повторов + `recursion_limit` |
| Checkpointer и `thread_id` | `InMemorySaver`, отдельный `thread_id` на каждый запрос |
| `interrupt()` перед действием с последствиями | подтверждение перевода длинного (дорогого) текста |
| Успешный, заблокированный, отклонённый сценарии | тесты без LLM: заглушка вместо модели |
| Схема графа и сравнение с ручной реализацией | этот README + раздел «Сравнение» (будет) |

## Запуск

### Frontend

```bash
cd frontend
npm install
npm run dev        # в PowerShell, если скрипты запрещены: npm.cmd run dev
```

Откройте http://localhost:5173. Пока backend не готов, переводит заглушка (`VITE_USE_MOCK=true`).

### Backend (в разработке)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate          # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # впишите LLM_API_KEY и LLM_MODEL
uvicorn app:app --reload --port 8000
```

## Правила для команды

- Ключи API — только в `.env`. Никогда не коммитим их в репозиторий.
- Новую работу ведём в отдельной ветке (`feature/...`) и вливаем в `main` через Pull Request.
- Перед пушем проверяем, что frontend собирается: `npm run build`.
