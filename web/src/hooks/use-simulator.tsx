import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { SAMPLE_PROGRAM } from '@/lib/sample'
import type {
  AssembleResult,
  ConsoleChunk,
  Label,
  Layout,
  ListingRow,
  MachineState,
  Message,
  Options,
  Reference,
  Status,
} from '@/lib/types'

const DEFAULT_OPTIONS: Options = {
  rv64: false,
  pseudo: true,
  startAtMain: false,
  selfModifying: false,
  warningsAreErrors: false,
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage may be unavailable */
  }
}

interface Assembled {
  source: string
  listing: ListingRow[]
  labels: Label[]
  layout: Layout
}

export interface Simulator {
  source: string
  setSource: (s: string) => void
  fileName: string
  setFileName: (s: string) => void
  options: Options
  updateOptions: (o: Partial<Options>) => Promise<void>

  status: Status
  machine: MachineState | null
  assembled: Assembled | null
  /** the source was edited after the last successful assembly */
  stale: boolean
  messages: Message[]
  hasErrors: boolean
  consoleLog: ConsoleChunk[]
  changed: ReadonlySet<string>
  busy: boolean

  breakpoints: ReadonlySet<number>
  toggleBreakpoint: (line: number) => void
  clearBreakpoints: () => void

  assemble: () => Promise<boolean>
  run: () => Promise<void>
  step: (n?: number) => Promise<void>
  stepBack: () => Promise<void>
  pause: () => Promise<void>
  stop: () => Promise<void>
  reset: () => Promise<void>
  sendInput: (text: string) => Promise<void>
  clearConsole: () => void

  reference: Reference | null
  loadReference: () => Promise<void>
  /** source line of the instruction at the PC, for editor highlighting */
  currentLine: number | null
}

const Ctx = createContext<Simulator | null>(null)

export function useSimulator(): Simulator {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSimulator outside provider')
  return v
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export function SimulatorProvider({ children }: { children: ReactNode }) {
  const [source, setSourceState] = useState<string>(() => load('rars.source', SAMPLE_PROGRAM))
  const [fileName, setFileName] = useState<string>(() => load('rars.fileName', 'program.s'))
  const [options, setOptionsState] = useState<Options>(() => ({
    ...DEFAULT_OPTIONS,
    ...load<Partial<Options>>('rars.options', {}),
  }))
  const [machine, setMachine] = useState<MachineState | null>(null)
  const [assembled, setAssembled] = useState<Assembled | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [consoleLog, setConsoleLog] = useState<ConsoleChunk[]>([])
  const [changed, setChanged] = useState<ReadonlySet<string>>(new Set())
  const [breakpoints, setBreakpoints] = useState<ReadonlySet<number>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [clearedAt, setClearedAt] = useState(0)
  const [reference, setReference] = useState<Reference | null>(null)

  const consoleRef = useRef<ConsoleChunk[]>([])
  const baseRef = useRef<MachineState | null>(null)
  const versionRef = useRef(-1)
  const sourceRef = useRef(source)
  const assembledRef = useRef<Assembled | null>(null)
  const machineRef = useRef<MachineState | null>(null)
  const breakpointsRef = useRef(breakpoints)
  const optionsRef = useRef(options)

  useEffect(() => {
    sourceRef.current = source
    save('rars.source', source)
  }, [source])
  useEffect(() => save('rars.fileName', fileName), [fileName])
  useEffect(() => {
    breakpointsRef.current = breakpoints
  }, [breakpoints])
  useEffect(() => {
    optionsRef.current = options
    save('rars.options', options)
  }, [options])

  const setSource = useCallback((s: string) => setSourceState(s), [])

  /** Merge a state snapshot from the server into the UI. */
  const apply = useCallback((st: MachineState, since: number | 'full') => {
    // ignore snapshots older than what we already show
    if (st.version < versionRef.current) return
    versionRef.current = st.version

    if (since === 'full') {
      consoleRef.current = st.console
      setClearedAt(0)
    } else {
      const have = consoleRef.current.length
      if (have < since) {
        // we missed chunks; resync lazily
        void api.state(0).then((full) => {
          consoleRef.current = full.console
          setConsoleLog(full.console)
        })
      } else if (have < since + st.console.length) {
        consoleRef.current = consoleRef.current.concat(st.console.slice(have - since))
      }
    }
    setConsoleLog(consoleRef.current)

    // highlight what changed since the machine last stood still
    if (st.status === 'RUNNING') {
      setChanged(new Set())
    } else {
      const base = baseRef.current
      const next = new Set<string>()
      if (base && st.status !== 'READY') {
        const diff = (tag: string, a: MachineState['registers'], b: MachineState['registers']) => {
          for (let i = 0; i < b.length; i++) if (a[i] && a[i].v !== b[i].v) next.add(`${tag}:${b[i].name}`)
        }
        diff('x', base.registers, st.registers)
        diff('f', base.fregisters, st.fregisters)
        diff('c', base.csrs, st.csrs)
        if (base.pc !== st.pc) next.add('pc')
      }
      setChanged(next)
      baseRef.current = st
    }
    machineRef.current = st
    setMachine(st)
  }, [])

  // push persisted settings to the server once
  useEffect(() => {
    api.options(optionsRef.current).catch(() => {})
  }, [])

  const updateOptions = useCallback(async (o: Partial<Options>) => {
    try {
      const res = await api.options(o)
      setOptionsState((prev) => ({ ...prev, ...res.options }))
      // settings affect assembly, so a previously assembled program is no longer valid
      assembledRef.current = null
      setAssembled(null)
      setMachine(null)
      machineRef.current = null
      baseRef.current = null
      versionRef.current = -1
    } catch (e) {
      toast.error(errMsg(e))
    }
  }, [])

  const wrap = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true)
    try {
      return await fn()
    } catch (e) {
      toast.error(errMsg(e))
      return undefined
    } finally {
      setBusy(false)
    }
  }, [])

  const assemble = useCallback(async (): Promise<boolean> => {
    const res = await wrap<AssembleResult>(() => api.assemble(sourceRef.current))
    if (!res) return false
    const src = sourceRef.current
    setMessages(res.messages)
    versionRef.current = -1
    baseRef.current = null
    if (!res.ok || !res.listing || !res.labels || !res.layout || !res.state) {
      assembledRef.current = null
      setAssembled(null)
      machineRef.current = null
      setMachine(null)
      consoleRef.current = []
      setConsoleLog([])
      setChanged(new Set())
      const n = res.messages.filter((m) => !m.warning).length
      toast.error(`Assembly failed with ${n} error${n === 1 ? '' : 's'}`)
      return false
    }
    const a: Assembled = { source: src, listing: res.listing, labels: res.labels, layout: res.layout }
    assembledRef.current = a
    setAssembled(a)
    apply(res.state, 'full')
    const w = res.messages.length
    toast.success(w ? `Assembled with ${w} warning${w === 1 ? '' : 's'}` : 'Assembled successfully')
    return true
  }, [apply, wrap])

  const isStale = () => !assembledRef.current || assembledRef.current.source !== sourceRef.current

  const breakpointAddresses = useCallback((): number[] => {
    const a = assembledRef.current
    if (!a) return []
    const out: number[] = []
    for (const line of breakpointsRef.current) {
      const row = a.listing.find((r) => r.line === line)
      if (row) out.push(Number(row.address))
    }
    return out
  }, [])

  const reset = useCallback(async () => {
    const st = await wrap(() => api.reset())
    if (st) {
      baseRef.current = null
      apply(st, 'full')
    }
  }, [apply, wrap])

  const run = useCallback(async () => {
    if (isStale()) {
      if (!(await assemble())) return
    } else if (machineRef.current?.status === 'TERMINATED') {
      const st = await wrap(() => api.reset())
      if (!st) return
      baseRef.current = null
      apply(st, 'full')
    }
    const since = consoleRef.current.length
    const st = await wrap(() => api.run(breakpointAddresses(), since))
    if (st) apply(st, since)
  }, [apply, assemble, breakpointAddresses, wrap])

  const step = useCallback(
    async (n = 1) => {
      if (isStale()) {
        if (!(await assemble())) return
      } else if (machineRef.current?.status === 'TERMINATED') {
        toast.info('Program has finished. Reset to run it again.')
        return
      }
      const since = consoleRef.current.length
      const st = await wrap(() => api.step(n, since))
      if (st) apply(st, since)
    },
    [apply, assemble, wrap],
  )

  const stepBack = useCallback(async () => {
    const st = await wrap(() => api.back())
    if (st) apply(st, 'full')
  }, [apply, wrap])

  const pause = useCallback(async () => {
    const st = await wrap(() => api.pause())
    if (st) apply(st, 'full')
  }, [apply, wrap])

  const stop = useCallback(async () => {
    const st = await wrap(() => api.stop())
    if (st) {
      baseRef.current = null
      apply(st, 'full')
    }
  }, [apply, wrap])

  const sendInput = useCallback(
    async (text: string) => {
      const since = consoleRef.current.length
      try {
        const st = await api.input(text, since)
        apply(st, since)
      } catch (e) {
        toast.error(errMsg(e))
      }
    },
    [apply],
  )

  const clearConsole = useCallback(() => setClearedAt(consoleRef.current.length), [])

  // poll while the program is running
  const running = machine?.status === 'RUNNING'
  useEffect(() => {
    if (!running) return
    let inflight = false
    const id = window.setInterval(async () => {
      if (inflight) return
      inflight = true
      const since = consoleRef.current.length
      try {
        apply(await api.state(since), since)
      } catch {
        /* transient; try again on the next tick */
      } finally {
        inflight = false
      }
    }, 100)
    return () => window.clearInterval(id)
  }, [running, apply])

  const toggleBreakpoint = useCallback((line: number) => {
    setBreakpoints((prev) => {
      const next = new Set(prev)
      if (!next.delete(line)) next.add(line)
      return next
    })
  }, [])
  const clearBreakpoints = useCallback(() => setBreakpoints(new Set()), [])

  const loadReference = useCallback(async () => {
    if (reference) return
    try {
      setReference(await api.reference())
    } catch (e) {
      toast.error(errMsg(e))
    }
  }, [reference])

  const status: Status = machine?.status ?? 'EMPTY'
  const stale = assembled != null && assembled.source !== source
  const hasErrors = messages.some((m) => !m.warning)

  const currentLine = useMemo(() => {
    if (!assembled || !machine || stale || status === 'EMPTY') return null
    const row = assembled.listing.find((r) => r.address === machine.pc)
    return row && row.line > 0 ? row.line : null
  }, [assembled, machine, stale, status])

  // "clear" only hides what was printed so far; the server keeps its own copy in sync
  const visibleConsole = useMemo(
    () => (clearedAt > 0 && clearedAt <= consoleLog.length ? consoleLog.slice(clearedAt) : consoleLog),
    [consoleLog, clearedAt],
  )

  const value: Simulator = {
    source,
    setSource,
    fileName,
    setFileName,
    options,
    updateOptions,
    status,
    machine,
    assembled,
    stale,
    messages,
    hasErrors,
    consoleLog: visibleConsole,
    changed,
    busy,
    breakpoints,
    toggleBreakpoint,
    clearBreakpoints,
    assemble,
    run,
    step,
    stepBack,
    pause,
    stop,
    reset,
    sendInput,
    clearConsole,
    reference,
    loadReference,
    currentLine,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
