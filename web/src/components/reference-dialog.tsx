import { useMemo, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useSimulator } from '@/hooks/use-simulator'

const plain = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')

export function ReferenceDialog() {
  const { reference, loadReference } = useSimulator()
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()

  const instructions = useMemo(
    () =>
      (reference?.instructions ?? []).filter(
        (i) => !needle || i.name.toLowerCase().includes(needle) || i.description.toLowerCase().includes(needle),
      ),
    [reference, needle],
  )
  const syscalls = useMemo(
    () =>
      (reference?.syscalls ?? []).filter(
        (s) =>
          !needle ||
          s.name.toLowerCase().includes(needle) ||
          String(s.number) === needle ||
          s.description.toLowerCase().includes(needle),
      ),
    [reference, needle],
  )

  return (
    <Dialog onOpenChange={(open) => open && void loadReference()}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button variant="ghost" size="icon" aria-label="Instruction reference">
                  <BookOpen />
                </Button>
              }
            />
          }
        />
        <TooltipContent>Instruction &amp; syscall reference</TooltipContent>
      </Tooltip>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Reference</DialogTitle>
          <DialogDescription>Instructions available in the current mode, and the ecall services (a7 selects the service).</DialogDescription>
        </DialogHeader>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. addi, branch, 4, print…" autoFocus />
        <Tabs defaultValue="ins" className="min-h-0 flex-1">
          <TabsList>
            <TabsTrigger value="ins">Instructions ({instructions.length})</TabsTrigger>
            <TabsTrigger value="sys">Syscalls ({syscalls.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="ins" className="min-h-0 overflow-auto rounded-md border">
            {!reference && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
            <ul className="divide-y">
              {instructions.map((i, idx) => (
                <li key={idx} className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-sm font-semibold">{i.format || i.name}</code>
                    {i.kind === 'pseudo' && <Badge variant="secondary">pseudo</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{i.description}</p>
                </li>
              ))}
            </ul>
          </TabsContent>
          <TabsContent value="sys" className="min-h-0 overflow-auto rounded-md border">
            {!reference && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
            <ul className="divide-y">
              {syscalls.map((s) => (
                <li key={s.number} className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="font-mono">{s.number}</Badge>
                    <span className="text-sm font-semibold">{s.name}</span>
                  </div>
                  <p className="mt-1 text-xs">{plain(s.description)}</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-xs text-muted-foreground">
                    <dt className="font-medium">Inputs</dt>
                    <dd className="whitespace-pre-line">{plain(s.inputs)}</dd>
                    <dt className="font-medium">Outputs</dt>
                    <dd className="whitespace-pre-line">{plain(s.outputs)}</dd>
                  </dl>
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
