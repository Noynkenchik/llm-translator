// Слой доступа к переводу. Интерфейс один, реализаций две:
//  - заглушка (mock) — работает без backend, чтобы делать интерфейс уже сейчас;
//  - настоящий запрос к backend (FastAPI + LangGraph), когда он появится.
//
// Контракт с backend:
//   POST /api/translate
//   запрос:  { "text": "...", "source": "auto" | "ru" | "en" | "de", "target": "ru" | "en" | "de" }
//   ответ:   { "translation": "...", "detected_source": "ru" | "en" | "de" }
//   ошибка:  HTTP 4xx/5xx и { "detail": "текст ошибки" }

export const LANGUAGES = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
]

export const MAX_CHARS = 2000

const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

export async function translate({ text, source, target, signal }) {
  return USE_MOCK
    ? mockTranslate({ text, source, target, signal })
    : backendTranslate({ text, source, target, signal })
}

async function backendTranslate({ text, source, target, signal }) {
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, source, target }),
    signal,
  })
  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json()).detail
    } catch {
      // ответ не JSON — оставим общее сообщение
    }
    throw new Error(detail || `Ошибка сервера: ${res.status}`)
  }
  return res.json()
}

// --- Заглушка ---------------------------------------------------------------

// Простейшее определение языка по буквам. Настоящее будет делать backend.
export function guessLanguage(text) {
  if (/[а-яё]/i.test(text)) return 'ru'
  if (/[äöüß]/i.test(text)) return 'de'
  return 'en'
}

function mockTranslate({ text, source, target, signal }) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const detected = source === 'auto' ? guessLanguage(text) : source
      const translation = detected === target ? text : `[${target.toUpperCase()}] ${text}`
      resolve({ translation, detected_source: detected })
    }, 600)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })
}
