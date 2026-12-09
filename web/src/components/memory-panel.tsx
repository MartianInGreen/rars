import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { usePersistent } from '@/hooks/use-persistent'
import { useSimulator } from '@/hooks/use-simulator'
import { api } from '@/lib/api'
import { hex32, printableAscii } from '@/lib/format'
import { cn } from '@/lib/utils'

const ROWS = 16
const WORDS_PER_ROW = 4
const PAGE_WORDS = ROWS * WORDS_PER_ROW

type Words = (number | null)[]

export function MemoryPanel() {
  const { assembled, machine, status } = useSimulator()
  const [address, setAddress] = useState<number>(0x10010000)
  const [input, setInput] = useState('0x10010000')
  const [words, setWords] = useState<Words>([])
  const [changed, setChanged] = useState<Set<number>>(new Set())
  const [fmt, setFmt] = usePersistent<'hex' | 'dec'>('rars.memfmt', 'hex')
  const lastLoaded = useRef<{ address: number; words: Words } | null>(null)
  const layout = assembled?.layout
  const version = machine?.version

  // start at the data segment of each freshly assembled program
  useEffect(() => {
    if (layout) jump(Number(layout.data))
  }, [layout])

  function jump(a: number) {
    const aligned = (a >>> 0) - ((a >>> 0) % 4)
    setAddress(aligned)
    setInput('0x' + aligned.toString(16).padStart(8, '0'))
  }

  const load = useMemo(
    () => async () => {
      if (!assembled) return
      try {
        const res = await api.memory(String(address), PAGE_WORDS)
        const prev = lastLoaded.current
        const ch = new Set<number>()
        if (prev && prev.address === address) {
          res.words.forEach((w, i) => {
            if (prev.words[i] !== w) ch.add(i)
          })
        }
        lastLoaded.current = { address, words: res.words }
        setWords(res.words)
        setChanged(ch)
      } catch {
        /* ignore transient errors */
      }
    },
    [address, assembled],
  )

  // refresh whenever the machine stands still in a new state; while running, refresh slowly
  useEffect(() => {
    if (status === 'RUNNING') {
      const id = window.setInterval(() => void load(), 600)
      return () => window.clearInterval(id)
    }
    void load()
  }, [load, version, status])

  const labelsByAddr = useMemo(() => {
    const m = new Map<number, string>()
    for (const l of assembled?.labels ?? []) m.set(Number(l.address), l.name)
    return m
  }, [assembled])

  const presets = useMemo(() => {
    if (!layout) return []
    const sp = machine?.registers.find((r) => r.name === 'sp')
    const list = [
      { key: 'data', label: '.data', addr: Number(layout.data) },
      { key: 'text', label: '.text', addr: Number(layout.text) },
      { key: 'heap', label: 'heap', addr: Number(layout.heap) },
      { key: 'gp', label: 'gp', addr: Number(layout.gp) },
      { key: 'sp', label: 'sp (stack pointer)', addr: sp ? Number(BigInt(sp.v) & 0xffffffffn) : Number(layout.sp) },
    ]
    for (const l of assembled?.labels ?? []) list.push({ key: 'l:' + l.name, label: l.name, addr: Number(l.address) })
    return list
  }, [layout, assembled, machine?.registers])

  function commitInput() {
    const t = input.trim()
    const lab = assembled?.labels.find((l) => l.name === t)
    if (lab) return jump(Number(lab.address))
    const n = t.toLowerCase().startsWith('0x') ? parseInt(t.slice(2), 16) : parseInt(t, 10)
    if (Number.isFinite(n)) jump(n)
  }

  const fmtWord = (w: number | null) => {
    if (w == null) return '—'
    return fmt === 'hex' ? w.toString(16).padStart(8, '0') : String(w | 0)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Select
          value=""
          onValueChange={(k) => {
            const p = presets.find((x) => x.key === k)
            if (p) jump(p.addr)
          }}
        >
          <SelectTrigger size="sm" className="w-40">
            <SelectValue placeholder="Jump to…" />
          </SelectTrigger>
          <SelectContent>
            {presets.map((p) => (
              <SelectItem key={p.key} value={p.key}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commitInput()}
          onBlur={commitInput}
          className="h-7 w-36 font-mono text-xs"
          aria-label="Address or label"
          spellCheck={false}
        />
        <Button size="icon-sm" variant="outline" onClick={() => jump(address - PAGE_WORDS * 4)} aria-label="Previous page">
          <ChevronLeft />
        </Button>
        <Button size="icon-sm" variant="outline" onClick={() => jump(address + PAGE_WORDS * 4)} aria-label="Next page">
          <ChevronRight />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => void load()} aria-label="Refresh">
          <RefreshCw />
        </Button>
        <ToggleGroup
          value={[fmt]}
          onValueChange={(v) => v[0] && setFmt(v[0] as 'hex' | 'dec')}
          variant="outline"
          size="sm"
          spacing={0}
          className="ml-auto"
        >
          <ToggleGroupItem value="hex">Hex</ToggleGroupItem>
          <ToggleGroupItem value="dec">Dec</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {!assembled ? (
          <p className="p-4 text-center text-sm text-muted-foreground">Assemble a program to inspect memory.</p>
        ) : (
          <table className="w-full font-mono text-xs">
            <thead className="sticky top-0 bg-background text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1 text-left font-medium">Address</th>
                {[0, 4, 8, 12].map((o) => (
                  <th key={o} className="px-2 py-1 text-right font-medium">
                    +{o}
                  </th>
                ))}
                <th className="px-3 py-1 text-left font-medium">ASCII</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: ROWS }, (_, r) => {
                const rowAddr = (address + r * WORDS_PER_ROW * 4) >>> 0
                const ws = words.slice(r * WORDS_PER_ROW, r * WORDS_PER_ROW + WORDS_PER_ROW)
                const label = [0, 1, 2, 3].map((k) => labelsByAddr.get(rowAddr + k * 4)).find(Boolean)
                const ascii = ws
                  .map((w) =>
                    w == null
                      ? '····'
                      : [0, 8, 16, 24].map((s) => printableAscii((w >>> s) & 0xff)).join(''),
                  )
                  .join('')
                return (
                  <tr key={r} className="border-b border-border/40 hover:bg-muted/50">
                    <td className="px-3 py-0.5 whitespace-nowrap text-muted-foreground">
                      {hex32(rowAddr)}
                      {label && <span className="ml-2 text-[var(--rv-label)]">{label}</span>}
                    </td>
                    {Array.from({ length: WORDS_PER_ROW }, (_, k) => (
                      <td
                        key={k}
                        className={cn(
                          'px-2 text-right tabular-nums',
                          changed.has(r * WORDS_PER_ROW + k) && 'bg-amber-400/25 dark:bg-amber-400/20',
                        )}
                      >
                        {fmtWord(ws[k] ?? null)}
                      </td>
                    ))}
                    <td className="px-3 whitespace-pre text-muted-foreground">{ascii}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
