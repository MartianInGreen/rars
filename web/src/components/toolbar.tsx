import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import {
  Cpu,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Hammer,
  Download,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Sun,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ReferenceDialog } from '@/components/reference-dialog'
import { SettingsDialog } from '@/components/settings-dialog'
import { useSimulator } from '@/hooks/use-simulator'
import { api } from '@/lib/api'

function ToolButton({
  icon: Icon,
  label,
  shortcut,
  onClick,
  disabled,
  variant = 'ghost',
  className,
}: {
  icon: LucideIcon
  label: string
  shortcut?: string
  onClick: () => void
  disabled?: boolean
  variant?: 'ghost' | 'default' | 'secondary' | 'outline' | 'destructive'
  className?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button variant={variant} size="sm" onClick={onClick} disabled={disabled} className={className} aria-label={label}>
            <Icon />
            <span className="hidden xl:inline">{label}</span>
          </Button>
        }
      />
      <TooltipContent>
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

export function Toolbar() {
  const sim = useSimulator()
  const { resolvedTheme, setTheme } = useTheme()
  const fileInput = useRef<HTMLInputElement>(null)
  const [examples, setExamples] = useState<string[]>([])
  const running = sim.status === 'RUNNING'
  const loaded = sim.status !== 'EMPTY'

  useEffect(() => {
    api.examples().then(setExamples).catch(() => {})
  }, [])

  const openText = (name: string, text: string) => {
    sim.setSource(text)
    sim.setFileName(name)
    sim.clearBreakpoints()
  }

  const loadExample = async (name: string) => {
    try {
      const ex = await api.example(name)
      openText(ex.name, ex.source)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  const download = () => {
    const blob = new Blob([sim.source], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = sim.fileName.endsWith('.s') || sim.fileName.endsWith('.asm') ? sim.fileName : sim.fileName + '.s'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b bg-card px-2">
      <div className="mr-2 flex items-center gap-2 pl-1">
        <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Cpu className="size-4" />
        </div>
        <span className="font-semibold tracking-tight">RARS</span>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="sm">
              <FileCode2 />
              <span className="max-w-40 truncate">{sim.fileName}</span>
            </Button>
          }
        />
        <DropdownMenuContent className="w-56">
          <DropdownMenuItem
            onClick={() => {
              openText('program.s', '')
            }}
          >
            <FilePlus2 /> New program
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => fileInput.current?.click()}>
            <FolderOpen /> Open file…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={download}>
            <Download /> Download source
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Examples</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 overflow-auto">
              {examples.length === 0 && <DropdownMenuItem disabled>No examples found</DropdownMenuItem>}
              {examples.map((n) => (
                <DropdownMenuItem key={n} onClick={() => void loadExample(n)}>
                  {n}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={sim.clearBreakpoints} disabled={sim.breakpoints.size === 0}>
            <Trash2 /> Clear all breakpoints
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={fileInput}
        type="file"
        accept=".s,.asm,.S,.txt,text/plain"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (f) openText(f.name, await f.text())
          e.target.value = ''
        }}
      />

      <Separator orientation="vertical" className="mx-2 h-6" />

      <ToolButton icon={Hammer} label="Assemble" shortcut="F3" onClick={() => void sim.assemble()} disabled={running || sim.busy} />
      <ToolButton
        icon={Play}
        label="Run"
        shortcut="F5"
        variant="default"
        onClick={() => void sim.run()}
        disabled={running || sim.busy}
      />
      <ToolButton icon={SkipForward} label="Step" shortcut="F7" onClick={() => void sim.step()} disabled={running || sim.busy} />
      <ToolButton
        icon={SkipBack}
        label="Back"
        shortcut="F8"
        onClick={() => void sim.stepBack()}
        disabled={running || sim.busy || !sim.machine?.canStepBack}
      />
      <ToolButton icon={Pause} label="Pause" shortcut="F9" onClick={() => void sim.pause()} disabled={!running} />
      <ToolButton
        icon={Square}
        label="Stop"
        shortcut="F10"
        onClick={() => void sim.stop()}
        disabled={!running && sim.status !== 'PAUSED'}
      />
      <ToolButton icon={RotateCcw} label="Reset" shortcut="F6" onClick={() => void sim.reset()} disabled={running || !loaded} />

      <div className="ml-auto flex items-center gap-1">
        <ReferenceDialog />
        <SettingsDialog />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Toggle theme"
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              >
                {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
              </Button>
            }
          />
          <TooltipContent>Toggle theme</TooltipContent>
        </Tooltip>
      </div>
    </header>
  )
}
