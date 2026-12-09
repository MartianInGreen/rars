import { useEffect, useMemo, useRef } from 'react'
import { useSimulator } from '@/hooks/use-simulator'
import { hex32 } from '@/lib/format'
import { cn } from '@/lib/utils'

export function ExecutePanel({ onReveal }: { onReveal: (line: number) => void }) {
  const { assembled, machine, stale, breakpoints, toggleBreakpoint, status } = useSimulator()
  const pcRef = useRef<HTMLTableRowElement>(null)

  const labelsAt = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const l of assembled?.labels ?? []) {
      if (l.data) continue
      m.set(l.address, [...(m.get(l.address) ?? []), l.name])
    }
    return m
  }, [assembled])

  // first row of every source line, so a breakpoint dot is shown once per line
  const firstRowOfLine = useMemo(() => {
    const seen = new Set<number>()
    const first = new Set<string>()
    for (const r of assembled?.listing ?? []) {
      if (r.line > 0 && !seen.has(r.line)) {
        seen.add(r.line)
        first.add(r.address)
      }
    }
    return first
  }, [assembled])

  const pc = machine?.pc
  useEffect(() => {
    if (status !== 'RUNNING') pcRef.current?.scrollIntoView({ block: 'nearest' })
  }, [pc, status])

  if (!assembled) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Assemble the program (F3) to see its machine code here.
      </div>
    )
  }

  return (
    <div className="h-full overflow-auto">
      {stale && (
        <div className="sticky top-0 z-10 border-b bg-amber-500/15 px-3 py-1 text-xs text-amber-700 dark:text-amber-300">
          The source has changed since it was assembled. This listing is out of date.
        </div>
      )}
      <table className="w-full border-collapse font-mono text-xs">
        <thead className="sticky top-0 z-[5] bg-background text-muted-foreground" style={{ top: stale ? 26 : 0 }}>
          <tr className="border-b">
            <th className="w-7 px-1 py-1.5" aria-label="Breakpoint" />
            <th className="px-2 py-1.5 text-left font-medium">Address</th>
            <th className="px-2 py-1.5 text-left font-medium">Code</th>
            <th className="px-2 py-1.5 text-left font-medium">Basic</th>
            <th className="px-2 py-1.5 text-left font-medium">Source</th>
          </tr>
        </thead>
        <tbody>
          {assembled.listing.map((r) => {
            const isPc = r.address === pc
            const hasBp = r.line > 0 && breakpoints.has(r.line) && firstRowOfLine.has(r.address)
            const labels = labelsAt.get(r.address)
            return [
              labels && (
                <tr key={`l${r.address}`} className="bg-muted/40">
                  <td />
                  <td colSpan={4} className="px-2 py-0.5 font-semibold text-[var(--rv-label)]">
                    {labels.join(', ')}:
                  </td>
                </tr>
              ),
              <tr
                key={r.address}
                ref={isPc ? pcRef : undefined}
                className={cn(
                  'border-b border-border/40 hover:bg-muted/50',
                  isPc && 'bg-primary/10 shadow-[inset_3px_0_0_var(--primary)]',
                )}
              >
                <td className="px-1 text-center">
                  {firstRowOfLine.has(r.address) && (
                    <button
                      type="button"
                      aria-label={`Toggle breakpoint at ${hex32(r.address)}`}
                      onClick={() => toggleBreakpoint(r.line)}
                      className="group inline-flex size-5 items-center justify-center"
                    >
                      <span
                        className={cn(
                          'size-2.5 rounded-full transition-colors',
                          hasBp ? 'bg-red-500' : 'bg-transparent group-hover:bg-red-500/40',
                        )}
                      />
                    </button>
                  )}
                </td>
                <td className="px-2 py-0.5 tabular-nums text-muted-foreground">{hex32(r.address)}</td>
                <td className="px-2 tabular-nums">{hex32(r.code)}</td>
                <td className="px-2 whitespace-pre">{r.basic}</td>
                <td
                  className="cursor-pointer px-2 whitespace-pre text-muted-foreground"
                  onClick={() => r.line > 0 && onReveal(r.line)}
                  title={r.line > 0 ? `Go to line ${r.line}` : undefined}
                >
                  {r.source && (
                    <>
                      <span className="mr-2 text-[10px] opacity-60">{r.line}</span>
                      {r.source.trim()}
                    </>
                  )}
                </td>
              </tr>,
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}
