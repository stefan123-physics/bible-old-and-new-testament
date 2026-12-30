'use client'

import { useEffect, useState } from 'react'
import { getReadableChunks } from '@/lib/readAloud'

/**
 * TEMPORARY: finds out why read-aloud is silent in Chrome on iPhone after the
 * page is translated. Shown only with ?debug=speech in the address.
 *
 * It only watches: speak() and cancel() are passed straight through to the
 * browser, and the read-aloud code does not know this panel exists.
 *
 * To remove: delete this file and its two lines in app/layout.tsx.
 */

/** WebKit sends no event at all when it refuses speech, so silence is timed. */
const NO_EVENT_AFTER_MS = 3000
const MAX_LINES = 80

type PageState = {
  htmlClass: string
  htmlLang: string
  fontTags: number
  firstLineFont: string
  voice: string
  started: boolean
}

const messageOf = (value: unknown) =>
  value instanceof Error ? `${value.name}: ${value.message}` : String(value)

function firstLineHasFont(): string {
  const root = document.getElementById('main-content')
  const first = root ? getReadableChunks(root)[0] : undefined
  if (!first) return 'no text found'
  return first.element.querySelector('font') ? 'YES' : 'NO'
}

export default function SpeechDebugPanel() {
  const [enabled, setEnabled] = useState(false)
  // Starts small, so the Listen panel's Play button stays reachable on a phone.
  const [open, setOpen] = useState(false)
  const [lines, setLines] = useState<string[]>([])
  const [page, setPage] = useState<PageState | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== 'speech') return
    setEnabled(true)

    const synth = window.speechSynthesis as SpeechSynthesis | undefined
    const loadedAt = performance.now()
    const timers = new Set<number>()
    let tapAt: number | null = null
    let started = false
    let count = 0

    const log = (text: string) => {
      const at = ((performance.now() - loadedAt) / 1000).toFixed(2)
      setLines((old) => [...old, `${at}s ${text}`].slice(-MAX_LINES))
    }
    const sinceTap = () =>
      tapAt === null ? 'no tap yet' : `${Math.round(performance.now() - tapAt)}ms after tap`

    log(synth ? `ready, ${synth.getVoices().length} voices` : 'NO speechSynthesis here')

    // Capture phase: runs before the Listen panel's own click handler.
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element | null)?.closest?.('.listen-panel button')
      if (!button) return
      tapAt = performance.now()
      const label = (button.getAttribute('aria-label') || button.textContent || '').trim()
      log(`TAP "${label.slice(0, 30)}" | first line <font>: ${firstLineHasFont()}`)
    }
    document.addEventListener('click', onClick, true)

    if (synth) {
      synth.speak = (utterance: SpeechSynthesisUtterance) => {
        const id = ++count
        let answered = false
        const voice = utterance.voice
          ? `${utterance.voice.name} (${utterance.voice.lang})`
          : 'none set'
        log(
          `#${id} speak() ${sinceTap()} | lang ${utterance.lang} | voice ${voice} | "${utterance.text.slice(0, 30)}"`,
        )
        utterance.addEventListener('start', () => {
          answered = true
          started = true
          log(`#${id} onstart ${sinceTap()}`)
        })
        utterance.addEventListener('end', () => {
          answered = true
          log(`#${id} onend`)
        })
        utterance.addEventListener('error', (event) => {
          answered = true
          log(`#${id} onerror: ${event.error || 'no name given'}`)
        })
        const timer = window.setTimeout(() => {
          timers.delete(timer)
          if (answered) return
          log(
            `#${id} NO EVENT after 3s | speaking=${synth.speaking} pending=${synth.pending} paused=${synth.paused}`,
          )
        }, NO_EVENT_AFTER_MS)
        timers.add(timer)
        SpeechSynthesis.prototype.speak.call(synth, utterance)
      }
      synth.cancel = () => {
        log('cancel()')
        SpeechSynthesis.prototype.cancel.call(synth)
      }
    }

    const onError = (event: ErrorEvent) => {
      // Where it happened tells the site's own errors from Chrome's scripts.
      const where = `${event.filename || 'unknown file'}:${event.lineno}:${event.colno}`
      const stack = event.error instanceof Error ? (event.error.stack ?? '') : ''
      log(`PAGE ERROR ${messageOf(event.error ?? event.message).slice(0, 200)} | ${where}`)
      if (stack) log(`  stack: ${stack.split('\n').slice(0, 6).join(' < ').slice(0, 500)}`)
    }
    const onRejection = (event: PromiseRejectionEvent) =>
      log(`PROMISE ERROR ${messageOf(event.reason).slice(0, 200)}`)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)

    // React reports recoverable errors through console.error.
    const originalConsoleError = console.error
    console.error = (...args: unknown[]) => {
      const text = args.map(messageOf).join(' ').slice(0, 200)
      // React can log while rendering, when state must not be set.
      queueMicrotask(() => log(`CONSOLE ERROR ${text}`))
      originalConsoleError(...args)
    }

    // A different Listen button element means React rebuilt the Listen panel.
    let listenButton: Element | null = null
    const refresh = () => {
      const current = document.querySelector('.listen-fab')
      if (listenButton && current !== listenButton) {
        log(current ? 'LISTEN PANEL REBUILT' : 'LISTEN PANEL GONE')
      }
      listenButton = current

      const select = document.querySelector<HTMLSelectElement>('.listen-panel select')
      setPage({
        htmlClass: document.documentElement.className || '(none)',
        htmlLang: document.documentElement.lang,
        fontTags: document.querySelectorAll('#main-content font').length,
        firstLineFont: firstLineHasFont(),
        voice: select?.selectedOptions[0]?.textContent ?? '(open the Listen panel)',
        started,
      })
    }
    refresh()
    const poll = window.setInterval(refresh, 1000)

    return () => {
      window.clearInterval(poll)
      timers.forEach((timer) => window.clearTimeout(timer))
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      console.error = originalConsoleError
      if (synth) {
        // Uncover the browser's own methods again.
        Reflect.deleteProperty(synth, 'speak')
        Reflect.deleteProperty(synth, 'cancel')
      }
    }
  }, [])

  if (!enabled) return null

  const summary = page
    ? [
        `html class: ${page.htmlClass} | lang: ${page.htmlLang}`,
        `<font> tags in text: ${page.fontTags} | in first line: ${page.firstLineFont}`,
        `chosen voice: ${page.voice}`,
        `speech has started since page load: ${page.started ? 'YES' : 'NO'}`,
      ]
    : []

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        [navigator.userAgent, ...summary, ...lines].join('\n'),
      )
      setCopied('Copied')
    } catch {
      setCopied('Copy failed')
    }
  }

  const buttonClass = 'min-h-9 rounded bg-white/20 px-3 font-bold'

  return (
    <div
      translate="no"
      data-read-aloud-ignore
      className="notranslate fixed inset-x-0 top-0 bg-black/90 px-2 pb-2 font-mono text-[11px] leading-snug text-white"
      style={{ zIndex: 9999, paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
    >
      <div className="flex items-center gap-2">
        <strong className="flex-1">Speech debug</strong>
        <button type="button" className={buttonClass} onClick={copy}>
          {copied || 'Copy'}
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            setLines([])
            setCopied('')
          }}
        >
          Clear
        </button>
        <button type="button" className={buttonClass} onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide' : 'Show'}
        </button>
      </div>
      {!open &&
        lines.slice(-2).reverse().map((line, i) => (
          <div key={lines.length - i} className="truncate">
            {line}
          </div>
        ))}
      {open && (
        <>
          {summary.map((line) => (
            <div key={line} className="wrap-break-word text-amber-200">
              {line}
            </div>
          ))}
          <ol className="mt-1 max-h-[45vh] overflow-y-auto border-t border-white/30 pt-1">
            {/* Newest first, so the latest result needs no scrolling. */}
            {[...lines].reverse().map((line, i) => (
              <li key={lines.length - i} className="wrap-break-word">
                {line}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
