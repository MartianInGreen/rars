import { useCallback, useEffect, useMemo, useState } from 'react'
import { Code2, Cpu } from 'lucide-react'
import { ConsolePanel } from '@/components/console-panel'
import { Editor } from '@/components/editor'
import { ExecutePanel } from '@/components/execute-panel'
import { MemoryPanel } from '@/components/memory-panel'
import { MessagesPanel } from '@/components/messages-panel'
import { RegistersPanel } from '@/components/registers-panel'
import { StatusBar } from '@/components/status-bar'
import { Toolbar } from '@/components/toolbar'
import { Badge } from '@/components/ui/badge'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePersistent } from '@/hooks/use-persistent'
import { useSimulator } from '@/hooks/use-simulator'

export default function App() {
  const sim = useSimulator()
  const [leftTab, setLeftTab] = usePersistent<string>('rars.lefttab', 'edit')
  const [bottomTab, setBottomTab] = usePersistent<string>('rars.bottomtab', 'console')
  const [reveal, setReveal] = useState<{ line: number; n: number } | null>(null)

  const revealLine = useCallback(
    (line: number) => {
      setLeftTab('edit')
      setReveal((r) => ({ line, n: (r?.n ?? 0) + 1 }))
    },
    [setLeftTab],
  )

  // RARS-style function key shortcuts
  const { assemble, run, step, stepBack, pause, stop, reset } = sim
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const actions: Record<string, () => Promise<unknown>> = {
        F3: assemble,
        F5: run,
        F6: reset,
        F7: step,
        F8: stepBack,
        F9: pause,
        F10: stop,
      }
      const fn = actions[e.key]
      if (fn) {
        e.preventDefault()
        void fn()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [assemble, run, step, stepBack, pause, stop, reset])

  // switch to the console when the program starts so output and input are visible
  useEffect(() => {
    if (sim.status === 'RUNNING') setBottomTab((t) => (t === 'messages' || t === 'memory' ? t : 'console'))
  }, [sim.status, setBottomTab])
  // surface assembler problems
  useEffect(() => {
    if (sim.hasErrors) setBottomTab('messages')
  }, [sim.hasErrors, setBottomTab])

  const mnemonics = useMemo(() => {
    const names = new Set<string>()
    for (const i of sim.reference?.instructions ?? []) names.add(i.name)
    return [...names]
  }, [sim.reference])
  useEffect(() => {
    void sim.loadReference()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const errCount = sim.messages.filter((m) => !m.warning).length

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <Toolbar />
      <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="66%" minSize="25%">
          <ResizablePanelGroup orientation="horizontal">
            <ResizablePanel defaultSize="66%" minSize="30%">
              <Tabs value={leftTab} onValueChange={(v) => setLeftTab(String(v))} className="h-full gap-0">
                <div className="flex items-center border-b px-2 py-1">
                  <TabsList>
                    <TabsTrigger value="edit" className="px-3">
                      <Code2 /> Editor
                    </TabsTrigger>
                    <TabsTrigger value="exec" className="px-3">
                      <Cpu /> Execute
                    </TabsTrigger>
                  </TabsList>
                  {sim.stale && leftTab === 'edit' && sim.assembled && (
                    <Badge variant="outline" className="ml-3">modified since last assembly</Badge>
                  )}
                </div>
                <TabsContent value="edit" className="min-h-0" keepMounted>
                  <Editor
                    value={sim.source}
                    onChange={sim.setSource}
                    breakpoints={sim.breakpoints}
                    onToggleBreakpoint={sim.toggleBreakpoint}
                    currentLine={sim.currentLine}
                    messages={sim.messages}
                    mnemonics={mnemonics}
                    reveal={reveal}
                  />
                </TabsContent>
                <TabsContent value="exec" className="min-h-0">
                  <ExecutePanel onReveal={revealLine} />
                </TabsContent>
              </Tabs>
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="34%" minSize="22%">
              <RegistersPanel />
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="34%" minSize="12%">
          <Tabs value={bottomTab} onValueChange={(v) => setBottomTab(String(v))} className="h-full gap-0">
            <div className="flex items-center border-b px-2 py-1">
              <TabsList>
                <TabsTrigger value="console" className="px-3">
                  Console
                  {sim.machine?.awaitingInput && <span className="size-1.5 animate-pulse rounded-full bg-sky-500" />}
                </TabsTrigger>
                <TabsTrigger value="messages" className="px-3">
                  Messages
                  {errCount > 0 && <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">{errCount}</Badge>}
                </TabsTrigger>
                <TabsTrigger value="memory" className="px-3">
                  Memory
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="console" className="min-h-0">
              <ConsolePanel />
            </TabsContent>
            <TabsContent value="messages" className="min-h-0">
              <MessagesPanel onReveal={revealLine} />
            </TabsContent>
            <TabsContent value="memory" className="min-h-0">
              <MemoryPanel />
            </TabsContent>
          </Tabs>
        </ResizablePanel>
      </ResizablePanelGroup>
      <StatusBar />
    </div>
  )
}
