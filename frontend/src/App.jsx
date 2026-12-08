import { useRef, useState } from 'react'
import { LANGUAGES, MAX_CHARS, translate } from './api'

const nameOf = (code) => LANGUAGES.find((l) => l.code === code)?.name ?? code

export default function App() {
  const [source, setSource] = useState('auto')
  const [target, setTarget] = useState('en')
  const [input, setInput] = useState('')
  const [output, setOutput] = useState('')
  const [detected, setDetected] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const abortRef = useRef(null)

  const canTranslate = input.trim().length > 0 && input.length <= MAX_CHARS && !loading

  async function handleTranslate() {
    if (!canTranslate) return
    abortRef.current?.abort() // отменяем предыдущий запрос, если он ещё идёт
    const controller = new AbortController()
    abortRef.current = controller

    setLoading(true)
    setError('')
    try {
      const res = await translate({ text: input, source, target, signal: controller.signal })
      setOutput(res.translation)
      setDetected(res.detected_source ?? null)
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'Не удалось перевести')
    } finally {
      if (abortRef.current === controller) setLoading(false)
    }
  }

  // Поменять языки местами вместе с текстом
  function handleSwap() {
    const from = source === 'auto' ? detected ?? (target === 'ru' ? 'en' : 'ru') : source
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
    <div className="page">
      <header className="header">
        <h1>Переводчик</h1>
        <p className="subtitle">Русский · English · Deutsch</p>
      </header>

      <div className="lang-bar">
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Язык оригинала">
          <option value="auto">
            {source === 'auto' && detected ? `Авто: ${nameOf(detected)}` : 'Определить язык'}
          </option>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>

        <button className="swap" onClick={handleSwap} title="Поменять языки" aria-label="Поменять языки">
          ⇄
        </button>

        <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Язык перевода">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
      </div>

      <main className="panels">
        <section className="panel">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Введите текст"
            autoFocus
          />
          <div className="panel-footer">
            <span className={input.length > MAX_CHARS ? 'counter over' : 'counter'}>
              {input.length} / {MAX_CHARS}
            </span>
            {input && (
              <button className="ghost" onClick={handleClear}>Очистить</button>
            )}
          </div>
        </section>

        <section className="panel result">
          <textarea value={output} readOnly placeholder={loading ? 'Перевожу…' : 'Перевод'} />
          <div className="panel-footer">
            <span className="hint">{loading ? 'Перевожу…' : ''}</span>
            {output && (
              <button className="ghost" onClick={handleCopy}>{copied ? 'Скопировано' : 'Копировать'}</button>
            )}
          </div>
        </section>
      </main>

      {error && <div className="error" role="alert">{error}</div>}

      <div className="actions">
        <button className="primary" onClick={handleTranslate} disabled={!canTranslate}>
          {loading ? 'Перевожу…' : 'Перевести'}
        </button>
        <span className="hint">или Ctrl + Enter</span>
      </div>
    </div>
  )
}
