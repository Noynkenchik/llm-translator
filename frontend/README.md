# Переводчик — frontend

React + Vite + Tailwind CSS v4. Два поля, языки RU / EN / DE, автоопределение языка, кнопка смены языков местами, Ctrl+Enter.

## Запуск
```
npm install
npm run dev
```
Сайт откроется на http://localhost:5173

## Где что лежит
- `src/App.jsx` — интерфейс.
- `src/api.js` — функция `translate()` и контракт с backend. Пока работает заглушка: `VITE_USE_MOCK=true`, перевод вида `[EN] текст`.
- `vite.config.js` — запросы `/api` уходят на `http://localhost:8000` (будущий FastAPI + LangGraph).

Чтобы подключить backend, создайте `.env` с `VITE_USE_MOCK=false`.
