// Слой доступа к переводу. Интерфейс один, реализаций две:
//  - заглушка (mock) — работает без backend;
//  - настоящий backend (FastAPI + LangGraph): VITE_USE_MOCK=false в frontend/.env
//
// Контракт с backend:
//   POST /api/translate         { text, source: "auto"|"ru"|"en"|"de"|"es", target: "ru"|"en"|"de"|"es" }
//                               source и target не могут совпадать (иначе 400)
//   POST /api/translate/resume  { thread_id, approved: true|false }
//   ответы:
//     { status: "done", translation, detected_source }
//     { status: "needs_confirmation", thread_id, message }   ← длинный текст, граф ждёт человека
//     { status: "cancelled" }
//   ошибка: HTTP 4xx/5xx и { detail: "текст ошибки" }

export const LANGUAGES = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
]

export const MAX_CHARS = 2000
export const CONFIRM_CHARS = 500 // как в backend/graph.py

const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

export function translate({ text, source, target, signal }) {
  return USE_MOCK
    ? mockTranslate({ text, source, target, signal })
    : post('/api/translate', { text, source, target }, signal)
}

export function resumeTranslation({ threadId, approved, signal }) {
  return USE_MOCK
    ? mockResume({ threadId, approved, signal })
    : post('/api/translate/resume', { thread_id: threadId, approved }, signal)
}

async function post(url, body, signal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    let detail = ''
    try {
      const data = await res.json()
      detail = typeof data.detail === 'string' ? data.detail : ''
    } catch {
      // ответ не JSON — оставим общее сообщение
    }
    throw new Error(detail || `Ошибка сервера: ${res.status}`)
  }
  return res.json()
}

// --- Заглушка ---------------------------------------------------------------

export function guessLanguage(text) {
  if (/[а-яё]/i.test(text)) return 'ru'
  if (/[äöüß]/i.test(text)) return 'de'
  if (/[ñ¿¡áéíóú]/i.test(text)) return 'es'
  return 'en'
}

const pending = new Map() // threadId → запрос, ждущий подтверждения

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })
}

function mockResult({ text, source, target }) {
  const detected = source === 'auto' ? guessLanguage(text) : source
  const translation = detected === target ? text : `[${target.toUpperCase()}] ${text}`
  return { status: 'done', translation, detected_source: detected }
}

async function mockTranslate({ text, source, target, signal }) {
  await delay(600, signal)
  if (text.length > CONFIRM_CHARS) {
    const threadId = crypto.randomUUID()
    pending.set(threadId, { text, source, target })
    return {
      status: 'needs_confirmation',
      thread_id: threadId,
      message: `Текст длинный (${text.length} символов), перевод будет дороже. Перевести?`,
    }
  }
  return mockResult({ text, source, target })
}

async function mockResume({ threadId, approved, signal }) {
  await delay(400, signal)
  const req = pending.get(threadId)
  pending.delete(threadId)
  if (!req) throw new Error('Запрос на подтверждение не найден или устарел')
  return approved ? mockResult(req) : { status: 'cancelled' }
}
