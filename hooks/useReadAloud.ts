'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  applyVoice,
  clearChunkHighlights,
  currentChunkText,
  getReadableChunks,
  getSelectionChunk,
  highlightChunk,
  installedFallback,
  pickDefaultVoice,
  recoverVoice,
  updateSelectionCache,
  usableVoices,
  type ReadChunk,
} from '@/lib/readAloud'

const VOICE_URI_KEY = 'read-aloud-voice-uri'

/** How long speech may take to begin before we check whether it was refused. */
const START_CHECK_MS = 3000

export type ReadAloudStatus = 'idle' | 'playing' | 'paused'

export type ReadMode = 'page' | 'selection'

type SessionState = {
  generation: number
  paused: boolean
  stopped: boolean
}

export function useReadAloud() {
  const [status, setStatus] = useState<ReadAloudStatus>('idle')
  const [chunks, setChunks] = useState<ReadChunk[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [rate, setRate] = useState(1)
  const [pitch, setPitch] = useState(1)
  const [volume, setVolume] = useState(1)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [voiceURI, setVoiceURI] = useState('')
  const [mode, setMode] = useState<ReadMode>('page')
  const [supported, setSupported] = useState(true)
  /** The browser ignored our request to speak; cleared by the next start. */
  const [blocked, setBlocked] = useState(false)

  const chunksRef = useRef<ReadChunk[]>([])
  const indexRef = useRef(0)
  const mainRef = useRef<HTMLElement | null>(null)
  const sessionRef = useRef<SessionState>({
    generation: 0,
    paused: false,
    stopped: true,
  })
  const settingsRef = useRef({ rate, pitch, volume, voiceURI })
  /** Once speech has begun, iPhone lets the page keep speaking without a tap. */
  const hasSpokenRef = useRef(false)

  useEffect(() => {
    settingsRef.current = { rate, pitch, volume, voiceURI }
  }, [rate, pitch, volume, voiceURI])

  const getMainRoot = useCallback(() => {
    if (typeof document === 'undefined') return null
    const root = document.getElementById('main-content')
    mainRef.current = root
    return root
  }, [])

  const loadVoices = useCallback(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return
    const list = usableVoices(window.speechSynthesis.getVoices())
    // Chrome can briefly report no voices mid-read; keep the choice through it.
    if (list.length === 0) return
    setVoices(list)
    setVoiceURI((current) => {
      if (current && list.some((v) => v.voiceURI === current)) return current
      // A voice that dropped out is replaced in its own language, not the page's.
      const sameLanguage = recoverVoice(list, current)
      if (sameLanguage) return sameLanguage.voiceURI
      const saved =
        typeof window !== 'undefined'
          ? localStorage.getItem(VOICE_URI_KEY) ?? undefined
          : undefined
      return pickDefaultVoice(list, saved)?.voiceURI ?? list[0]?.voiceURI ?? ''
    })
  }, [])

  const setVoiceURIAndSave = useCallback((uri: string) => {
    setVoiceURI(uri)
    if (typeof window !== 'undefined' && uri) {
      localStorage.setItem(VOICE_URI_KEY, uri)
    }
  }, [])

  const stop = useCallback(() => {
    sessionRef.current.generation += 1
    sessionRef.current.stopped = true
    sessionRef.current.paused = false
    window.speechSynthesis?.cancel()
    if (mainRef.current) clearChunkHighlights(mainRef.current)
    setStatus('idle')
    setCurrentIndex(0)
    indexRef.current = 0
    chunksRef.current = []
    setChunks([])
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!window.speechSynthesis) {
      setSupported(false)
      return
    }
    getMainRoot()
    loadVoices()
    window.speechSynthesis.onvoiceschanged = loadVoices

    const onStop = () => stop()
    window.addEventListener('read-aloud-stop', onStop)
    document.addEventListener('selectionchange', updateSelectionCache)

    return () => {
      window.speechSynthesis.onvoiceschanged = null
      window.speechSynthesis.cancel()
      window.removeEventListener('read-aloud-stop', onStop)
      document.removeEventListener('selectionchange', updateSelectionCache)
    }
  }, [getMainRoot, loadVoices, stop])

  const speakChunk = useCallback(
    (index: number) => {
      const session = sessionRef.current
      if (session.stopped) return

      const list = chunksRef.current
      if (!list.length || index >= list.length) {
        stop()
        return
      }

      const generation = session.generation
      const chunk = list[index]
      indexRef.current = index
      setCurrentIndex(index)
      highlightChunk(chunk.element)

      // Read the text only now, after scrolling it into view: on a page Chrome
      // has translated, later verses are still English until they are seen.
      // The very first one must not wait: see currentChunkText.
      void currentChunkText(chunk, { wait: hasSpokenRef.current }).then((text) => {
        const now = sessionRef.current
        if (now.generation !== generation || now.stopped) return

        const { rate: r, pitch: p, volume: v, voiceURI: uri } = settingsRef.current

        const utterance = new SpeechSynthesisUtterance(text)
        utterance.rate = r
        utterance.pitch = p
        utterance.volume = v

        // Sets utterance.lang too — without it the browser reads in its own UI
        // language rather than the chosen voice's.
        const available = window.speechSynthesis?.getVoices() ?? []
        const used = applyVoice(utterance, available, uri)

        let answered = false
        utterance.onstart = () => {
          answered = true
          hasSpokenRef.current = true
        }

        utterance.onend = () => {
          answered = true
          const current = sessionRef.current
          if (
            current.generation !== generation ||
            current.stopped ||
            current.paused
          ) {
            return
          }
          window.setTimeout(() => {
            const after = sessionRef.current
            if (
              after.generation !== generation ||
              after.stopped ||
              after.paused
            ) {
              return
            }
            speakChunk(index + 1)
          }, 280)
        }

        utterance.onerror = (event) => {
          answered = true
          const current = sessionRef.current
          if (current.generation !== generation || current.stopped) return
          if (event.error === 'interrupted' || event.error === 'canceled') return
          // An online voice that failed mid-read: carry on with an installed
          // voice in the same language and retry this chunk, rather than let
          // Chrome pick a voice of its own.
          const fallback = installedFallback(available, used)
          if (fallback) {
            settingsRef.current = { ...settingsRef.current, voiceURI: fallback.voiceURI }
            setVoiceURI(fallback.voiceURI)
            speakChunk(index)
            return
          }
          if (index < list.length - 1) speakChunk(index + 1)
          else stop()
        }

        window.speechSynthesis.speak(utterance)
        setStatus(session.paused ? 'paused' : 'playing')

        // iPhone refuses speech without any event, which would leave the panel
        // "playing" in silence. A slow voice still counts as speaking or
        // pending, so only a request that was dropped ends up here.
        window.setTimeout(() => {
          const after = sessionRef.current
          if (answered || after.generation !== generation || after.stopped) return
          if (after.paused) return
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) return
          stop()
          setBlocked(true)
        }, START_CHECK_MS)
      })
    },
    [stop],
  )

  const start = useCallback(
    (readMode: ReadMode = 'page'): boolean => {
      const root = getMainRoot()
      if (!supported || !root) return false

      sessionRef.current.generation += 1
      sessionRef.current.stopped = false
      sessionRef.current.paused = false
      setBlocked(false)
      window.speechSynthesis.cancel()
      clearChunkHighlights(root)

      let list: ReadChunk[] = []
      let activeMode: ReadMode = readMode

      if (readMode === 'selection') {
        const selected = getSelectionChunk()
        if (!selected) return false
        list = [selected]
      } else {
        list = getReadableChunks(root)
        activeMode = 'page'
      }

      if (!list.length) return false

      setMode(activeMode)
      chunksRef.current = list
      setChunks(list)
      indexRef.current = 0
      setCurrentIndex(0)

      // Lets the guided tour's narration stand down rather than talk over us.
      window.dispatchEvent(new CustomEvent('read-aloud-started'))

      window.setTimeout(() => speakChunk(0), 50)
      return true
    },
    [supported, speakChunk, getMainRoot],
  )

  const pause = useCallback(() => {
    if (!window.speechSynthesis.speaking || window.speechSynthesis.paused) {
      return
    }
    sessionRef.current.paused = true
    window.speechSynthesis.pause()
    setStatus('paused')
  }, [])

  const resume = useCallback(() => {
    if (!sessionRef.current.paused) return
    sessionRef.current.paused = false
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
    }
    setStatus('playing')
  }, [])

  const togglePlayPause = useCallback(() => {
    if (status === 'playing') pause()
    else if (status === 'paused') resume()
    else start(mode)
  }, [status, pause, resume, start, mode])

  const skip = useCallback(
    (delta: number) => {
      const next = indexRef.current + delta
      if (next < 0 || next >= chunksRef.current.length) return

      sessionRef.current.generation += 1
      sessionRef.current.paused = false
      sessionRef.current.stopped = false
      window.speechSynthesis.cancel()

      window.setTimeout(() => speakChunk(next), 80)
    },
    [speakChunk],
  )

  const progress =
    chunks.length > 0 ? ((currentIndex + 1) / chunks.length) * 100 : 0

  return {
    supported,
    blocked,
    status,
    chunks,
    currentIndex,
    progress,
    rate,
    setRate,
    pitch,
    setPitch,
    volume,
    setVolume,
    voices,
    voiceURI,
    setVoiceURI: setVoiceURIAndSave,
    mode,
    start,
    stop,
    pause,
    resume,
    togglePlayPause,
    skip,
  }
}
