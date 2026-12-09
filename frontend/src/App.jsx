import { useRef, useState } from 'react'
import { LANGUAGES, MAX_CHARS, resumeTranslation, translate } from './api'

const nameOf = (code) => LANGUAGES.find((l) => l.code === code)?.name ?? code

// Повторяющиеся наборы классов вынесены в константы — так JSX читается легче
const selectCls =
  'w-full appearance-none rounded-xl border border-slate-200 bg-white px-4 py-2.5 pr-10 text-sm font-medium ' +
  'text-slate-800 shadow-sm outline-none transition hover:border-indigo-300 focus:border-indigo-500 ' +
  'focus:ring-4 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

const textareaCls =
  'min-h-56 w-full flex-1 resize-y bg-transparent p-5 text-lg leading-relaxed text-slate-800 outline-none ' +
  'placeholder:text-slate-400 md:min-h-72 dark:text-slate-100 dark:placeholder:text-slate-500'

const linkBtnCls =
  'rounded-lg px-2.5 py-1 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50 ' +
  'dark:text-indigo-400 dark:hover:bg-indigo-500/10'

function Select({ label, value, onChange, children }) {
  return (
    <div className="relative">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
        {children}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-400">▾</span>
    </div>
  )
}

function Spinner() {
  return (
    <span className="inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
  )
}

export default function App() {
  const [source, setSource] = useState('auto')
  const [target, setTarget] = useState('en')
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [detected, setDetected] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(null) // { threadId, message } — граф ждёт ответа человека
  const [info, setInfo] = useState('')
  const abortRef = useRef(null)

  const tooLong = input.length > MAX_CHARS
  const busy = loading || Boolean(confirm) // ждём ответа модели или человека
  const canTranslate = input.trim().length > 0 && !tooLong && !busy

  // Общая обёртка для запросов: отмена предыдущего, индикатор загрузки, ошибки
  async function runRequest(request) {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setError('')
    setInfo('')
    try {
      const res = await request(controller.signal)
      if (res.status === 'needs_confirmation') {
        setConfirm({ threadId: res.thread_id, message: res.message })
      } else if (res.status === 'cancelled') {
        setInfo('Перевод отменён')
      } else {
        setOutput(res.translation)
        setDetected(res.detected_source ?? null)
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'Не удалось перевести')
    } finally {
      if (abortRef.current === controller) setLoading(false)
    }
  }

  function handleTranslate() {
    if (!canTranslate) return
    runRequest((signal) => translate({ text: input, source, target, signal }))
  }

  function handleConfirm(approved) {
    const { threadId } = confirm
    setConfirm(null)
    runRequest((signal) => resumeTranslation({ threadId, approved, signal }))
  }

  // Поменять языки местами вместе с текстом. Пока идёт перевод, кнопка заблокирована.
  function handleSwap() {
    if (busy) return
    const known = LANGUAGES.some((l) => l.code === detected) ? detected : null // "other" не подходит
    const from = source === 'auto' ? known ?? (target === 'ru' ? 'en' : 'ru') : source
    setSource(target)
    setTarget(from === target ? (target === 'ru' ? 'en' : 'ru') : from)
    setInput(output)
    setOutput(input)
    setDetected(null)
  }

  function handleClear() {
    abortRef.current?.abort()
    setInput('')
    setOutput('')
    setDetected(null)
    setError('')
    setInfo('')
    setConfirm(null)
    setLoading(false)
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(output)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setError('Не удалось скопировать')
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      handleTranslate()
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-indigo-50 to-sky-50 text-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 dark:text-slate-100">
      <div className="mx-auto max-w-5xl px-4 py-10 md:py-16">
        {/* Заголовок */}
        <header className="mb-8 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-bold text-white shadow-lg shadow-indigo-600/30">
            文
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Переводчик</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {LANGUAGES.map((l) => l.name).join(' · ')}
            </p>
          </div>
        </header>

        {/* Карточка переводчика */}
        <div className="overflow-hidden rounded-3xl border border-white/60 bg-white/70 shadow-xl shadow-slate-900/5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
          {/* Выбор языков */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-slate-200/70 p-4 dark:border-slate-800">
            <Select label="Язык оригинала" value={source} onChange={setSource}>
              <option value="auto">
                {source === 'auto' && detected ? `Авто: ${nameOf(detected)}` : 'Определить язык'}
              </option>
              {/* Язык, выбранный справа, слева выбрать нельзя: перевод «с русского на русский» не нужен */}
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} disabled={l.code === target}>{l.name}</option>
              ))}
            </Select>

            <button
              onClick={handleSwap}
              disabled={busy}
              title={busy ? 'Дождитесь перевода' : 'Поменять языки'}
              aria-label="Поменять языки"
              className="flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-lg text-slate-600 shadow-sm transition hover:rotate-180 hover:border-indigo-300 hover:text-indigo-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:rotate-0 disabled:hover:border-slate-200 disabled:hover:text-slate-600 disabled:active:scale-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              ⇄
            </button>

            <Select label="Язык перевода" value={target} onChange={setTarget}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} disabled={l.code === source}>{l.name}</option>
              ))}
            </Select>
          </div>

          {/* Два поля */}
          <div className="grid md:grid-cols-2">
            <section className="flex flex-col border-slate-200/70 focus-within:bg-white/60 md:border-r dark:border-slate-800 dark:focus-within:bg-slate-900/40">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Введите текст"
                autoFocus
                className={textareaCls}
              />
              <div className="flex h-12 items-center justify-between px-4">
                <span className={`text-xs tabular-nums ${tooLong ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>
                  {input.length} / {MAX_CHARS}
                </span>
                {input && (
                  <button onClick={handleClear} className={linkBtnCls}>Очистить</button>
                )}
              </div>
            </section>

            <section className="flex flex-col border-t border-slate-200/70 bg-slate-50/70 md:border-t-0 dark:border-slate-800 dark:bg-slate-950/30">
              <textarea
                value={output}
                readOnly
                placeholder={loading ? 'Перевожу…' : 'Перевод'}
                className={`${textareaCls} transition-opacity ${loading ? 'opacity-50' : ''}`}
              />
              <div className="flex h-12 items-center justify-between px-4">
                <span className="flex items-center gap-2 text-xs text-slate-400">
                  {loading && (<><Spinner /> Перевожу…</>)}
                </span>
                {output && (
                  <button onClick={handleCopy} className={linkBtnCls}>
                    {copied ? '✓ Скопировано' : 'Копировать'}
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>

        {confirm && (
          <div role="alertdialog" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <span>{confirm.message}</span>
            <div className="flex gap-2">
              <button
                onClick={() => handleConfirm(true)}
                className="rounded-lg bg-amber-500 px-4 py-1.5 font-semibold text-white transition hover:bg-amber-600"
              >
                Да, перевести
              </button>
              <button
                onClick={() => handleConfirm(false)}
                className="rounded-lg px-4 py-1.5 font-medium transition hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Отмена
              </button>
            </div>
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-white/70 px-4 py-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            {info}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Кнопка перевода */}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button
            onClick={handleTranslate}
            disabled={!canTranslate}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-7 py-3 font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            {loading && <Spinner />}
            {loading ? 'Перевожу…' : 'Перевести'}
          </button>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            или <kbd className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900">Ctrl</kbd>
            {' + '}
            <kbd className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900">Enter</kbd>
          </span>
        </div>
      </div>
    </div>
  )
}
