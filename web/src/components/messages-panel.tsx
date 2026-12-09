import { AlertTriangle, CircleCheck, CircleX, Info } from 'lucide-react'
import { useSimulator } from '@/hooks/use-simulator'
import { cn } from '@/lib/utils'

export function MessagesPanel({ onReveal }: { onReveal: (line: number) => void }) {
  const { messages, machine, assembled, status } = useSimulator()
  const stopReason = machine?.stopReason

  return (
    <div className="h-full overflow-auto p-2 text-sm">
      {messages.length === 0 && !assembled && (
        <p className="p-2 text-muted-foreground">No messages yet. Assemble the program with F3.</p>
      )}
      {messages.map((m, i) => (
        <button
          key={i}
          type="button"
          onClick={() => m.line > 0 && onReveal(m.line)}
          className={cn(
            'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted',
            m.warning ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-red-300',
          )}
        >
          {m.warning ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <CircleX className="mt-0.5 size-4 shrink-0" />}
          <span className="font-mono text-xs leading-5">
            {m.line > 0 && <span className="mr-2 font-semibold">line {m.line}{m.column > 0 ? `:${m.column}` : ''}</span>}
            {m.message}
          </span>
        </button>
      ))}
      {assembled && messages.length === 0 && (
        <p className="flex items-center gap-2 px-2 py-1.5 text-emerald-700 dark:text-emerald-400">
          <CircleCheck className="size-4" /> Assembled {assembled.listing.length} instructions without problems.
        </p>
      )}
      {machine?.error && (
        <p className="mt-1 flex items-start gap-2 rounded-md bg-red-500/10 px-2 py-1.5 text-red-700 dark:text-red-300">
          <CircleX className="mt-0.5 size-4 shrink-0" />
          <span className="font-mono text-xs leading-5 whitespace-pre-wrap">{machine.error}</span>
        </p>
      )}
      {status === 'PAUSED' && stopReason && (
        <p className="mt-1 flex items-center gap-2 px-2 py-1.5 text-muted-foreground">
          <Info className="size-4" />
          Paused ({stopReason === 'BREAKPOINT' ? 'breakpoint or ebreak' : stopReason === 'MAX_STEPS' ? 'step complete' : stopReason.toLowerCase()}).
        </p>
      )}
      {status === 'TERMINATED' && !machine?.error && (
        <p className="mt-1 flex items-center gap-2 px-2 py-1.5 text-muted-foreground">
          <Info className="size-4" />
          Program terminated: {stopReason === 'CLIFF_TERMINATION' ? 'ran past the end of the program' : 'exit'} (code {machine?.exitCode}).
        </p>
      )}
    </div>
  )
}
