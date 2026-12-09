import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSimulator } from '@/hooks/use-simulator'
import type { Options } from '@/lib/types'

const ROWS: { key: keyof Options; title: string; help: string }[] = [
  { key: 'rv64', title: '64-bit (RV64)', help: 'Simulate RV64IMFDN with 64-bit registers instead of RV32.' },
  { key: 'pseudo', title: 'Allow pseudo-instructions', help: 'Accept li, la, mv, call, … and expand them while assembling.' },
  { key: 'startAtMain', title: 'Start at global main', help: 'Begin execution at the label "main" instead of the first instruction.' },
  { key: 'selfModifying', title: 'Self-modifying code', help: 'Allow programs to write into the text segment.' },
  { key: 'warningsAreErrors', title: 'Treat warnings as errors', help: 'Refuse to assemble programs that produce warnings.' },
]

export function SettingsDialog() {
  const { options, updateOptions, status } = useSimulator()
  const locked = status === 'RUNNING'
  return (
    <Dialog>
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button variant="ghost" size="icon" aria-label="Settings">
                  <Settings />
                </Button>
              }
            />
          }
        />
        <TooltipContent>Settings</TooltipContent>
      </Tooltip>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Simulator settings</DialogTitle>
          <DialogDescription>Changing a setting discards the current assembly; assemble again afterwards.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 pt-2">
          {ROWS.map((r) => (
            <div key={r.key} className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor={`opt-${r.key}`}>{r.title}</Label>
                <p className="text-xs text-muted-foreground">{r.help}</p>
              </div>
              <Switch
                id={`opt-${r.key}`}
                checked={options[r.key]}
                disabled={locked}
                onCheckedChange={(v) => void updateOptions({ [r.key]: v })}
              />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
