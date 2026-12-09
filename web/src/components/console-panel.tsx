import { useEffect, useRef, useState } from 'react'
import { Eraser, SendHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSimulator } from '@/hooks/use-simulator'
import { cn } from '@/lib/utils'

const STREAM_CLASS: Record<string, string> = {
  stdout: '',
  stderr: 'text-red-600 dark:text-red-400',
  stdin: 'text-sky-600 dark:text-sky-400 font-semibold',
  system: 'text-muted-foreground italic',
}

export function ConsolePanel() {
  const { consoleLog, machine, status, sendInput, clearConsole } = useSimulator()
  const [text, setText] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const waiting = machine?.awaitingInput ?? false
  const canType = status === 'RUNNING'

  useEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [consoleLog])

  useEffect(() => {
    if (waiting) inputRef.current?.focus()
  }, [waiting])

  const submit = () => {
    if (!canType) return
    void sendInput(text + '\n')
    setText('')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        className="min-h-0 flex-1 overflow-auto bg-muted/20 p-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap break-words"
      >
        {consoleLog.length === 0 && (
          <span className="text-muted-foreground">Program output appears here.</span>
        )}
        {consoleLog.map((c, i) => (
          <span key={i} className={cn(STREAM_CLASS[c.stream])}>
            {c.text}
          </span>
        ))}
        {status === 'TERMINATED' && (
          <div className="mt-2 text-xs text-muted-foreground">
            — program finished{machine?.error ? ' with an error' : ` (exit code ${machine?.exitCode ?? 0})`} —
          </div>
        )}
      </div>
      <form
        className="flex items-center gap-2 border-t p-2"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!canType}
          placeholder={
            waiting ? 'The program is waiting for input — type and press Enter' : canType ? 'Type input for the program…' : 'Input is available while the program runs'
          }
          className={cn('font-mono', waiting && 'ring-2 ring-sky-500/60')}
          spellCheck={false}
          autoComplete="off"
        />
        <Button type="submit" size="icon" variant="secondary" disabled={!canType} aria-label="Send input">
          <SendHorizontal />
        </Button>
        <Button type="button" size="icon" variant="ghost" onClick={clearConsole} aria-label="Clear console" title="Clear console">
          <Eraser />
        </Button>
      </form>
    </div>
  )
}
