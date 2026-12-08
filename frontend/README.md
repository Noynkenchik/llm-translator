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
- `src/api.js` — функции `translate()` / `resumeTranslation()` и контракт с backend. Без `.env` работает заглушка (`VITE_USE_MOCK=true`).
- `vite.config.js` — запросы `/api` уходят на backend `http://127.0.0.1:8000`.

Чтобы подключить настоящий backend, создайте `frontend/.env` со строкой `VITE_USE_MOCK=false`.
