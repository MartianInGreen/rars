import { Badge } from '@/components/ui/badge'
import { useSimulator } from '@/hooks/use-simulator'
import { hex32 } from '@/lib/format'
import type { Status } from '@/lib/types'
import { cn } from '@/lib/utils'

const LABEL: Record<Status, string> = {
  EMPTY: 'Not assembled',
  READY: 'Ready',
  RUNNING: 'Running',
  PAUSED: 'Paused',
  TERMINATED: 'Finished',
}

const DOT: Record<Status, string> = {
  EMPTY: 'bg-muted-foreground',
  READY: 'bg-sky-500',
  RUNNING: 'bg-emerald-500 animate-pulse',
  PAUSED: 'bg-amber-500',
  TERMINATED: 'bg-zinc-500',
}

export function StatusBar() {
  const { status, machine, stale, hasErrors, options, breakpoints } = useSimulator()
  const instret = machine?.csrs.find((c) => c.name === 'instret')?.v
  const failed = status === 'TERMINATED' && machine?.error
  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t bg-card px-3 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5 font-medium text-foreground">
        <span className={cn('size-2 rounded-full', failed ? 'bg-red-500' : DOT[status])} />
        {failed ? 'Terminated with error' : LABEL[status]}
      </span>
      {stale && <Badge variant="outline" className="h-4 text-[10px]">source modified</Badge>}
      {hasErrors && status === 'EMPTY' && <Badge variant="destructive" className="h-4 text-[10px]">assembly errors</Badge>}
      {machine && status !== 'EMPTY' && (
        <>
          <span className="font-mono">pc {hex32(machine.pc)}</span>
          {instret && <span className="font-mono">{instret} instr</span>}
        </>
      )}
      <span className="ml-auto flex items-center gap-3">
        {breakpoints.size > 0 && <span>{breakpoints.size} breakpoint{breakpoints.size === 1 ? '' : 's'}</span>}
        <span className="font-mono">{options.rv64 ? 'RV64IMFDN' : 'RV32IMFDN'}</span>
      </span>
    </footer>
  )
}
