import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BookOpen, Bug, Info, Cog, FileText, Hammer, Heart, History, Layers, ListTree, Rocket, Search, Terminal, TriangleAlert, Wrench, Zap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/logo'
import { Kbd } from '@/components/ui/kbd'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { api } from '@/lib/api'
import { useSimulator } from '@/hooks/use-simulator'
import { cn } from '@/lib/utils'

const plain = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')

/** Turns one of the simulator's bundled HTML pages into safe markup (no scripts, styles, images or handlers). */
function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style, iframe, object, embed, img, link, meta, title, form').forEach((n) => n.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith('on') || a.name === 'style' || a.name === 'class' || a.name === 'bgcolor') el.removeAttribute(a.name)
    }
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') ?? ''
      if (/^https?:/i.test(href)) {
        el.setAttribute('target', '_blank')
        el.setAttribute('rel', 'noreferrer noopener')
      } else el.removeAttribute('href')
    }
  })
  return doc.body.innerHTML
}

function Doc({ topic }: { topic: string }) {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    setHtml(null)
    setError(null)
    api
      .help(topic)
      .then((r) => live && setHtml(sanitize(r.html)))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [topic])
  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (html === null) return <p className="text-sm text-muted-foreground">Loading…</p>
  return <div className="help-doc" dangerouslySetInnerHTML={{ __html: html }} />
}

function Page({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <div className="help-doc">
      <h1>{title}</h1>
      {lead && <p className="text-base text-muted-foreground">{lead}</p>}
      {children}
    </div>
  )
}

const QuickStart = (
  <Page title="Quick start" lead="Write RISC-V assembly, run it on the Java simulator, and watch registers and memory change.">
    <h2>1. Write or load a program</h2>
    <p>
      Type into the editor, or use the file menu (top left) to open a <code>.s</code> file, start a new one, or load one of the bundled
      examples. Your code is kept in the browser.
    </p>
    <pre>{`.data
msg:  .asciz "Hello, RARS!\\n"
.text
main:
    la   a0, msg      # address of the string
    li   a7, 4        # ecall service 4 = PrintString
    ecall
    li   a7, 10       # service 10 = Exit
    ecall`}</pre>
    <h2>2. Assemble</h2>
    <p>
      Press <Kbd>F3</Kbd>. Errors and warnings appear in the Messages panel; click one to jump to its line. A successful assemble
      loads the program into the simulator and fills the instruction view with addresses, machine code and the original source.
    </p>
    <h2>3. Run or step</h2>
    <ul>
      <li><Kbd>F5</Kbd> Run to the end, or until a breakpoint. <Kbd>F9</Kbd> pauses, <Kbd>F10</Kbd> stops.</li>
      <li><Kbd>F7</Kbd> Step one instruction. <Kbd>F8</Kbd> steps <em>back</em> (undo) — registers and memory are restored.</li>
      <li><Kbd>F6</Kbd> Reset registers, memory and the program counter.</li>
    </ul>
    <h2>4. Inspect</h2>
    <p>
      Registers (integer, floating point and CSRs) highlight when they change. The Memory panel shows the data and stack segments; type an
      address to jump. Program output and input go through the Console panel — when the program reads, type your input there.
    </p>
    <h2>Where next?</h2>
    <p>
      Browse <strong>Instructions</strong> and <strong>System calls</strong> in the sidebar for every operation you can use, then read
      <strong> Debugging</strong> for breakpoints and stepping, and <strong>Macros</strong> for reusable code snippets.
    </p>
  </Page>
)

const Concepts = (
  <Page title="Programs, sections and ecalls" lead="The handful of ideas every RARS program is built from.">
    <h2>Sections and labels</h2>
    <p>
      <code>.text</code> holds instructions and <code>.data</code> holds static data. A label like <code>main:</code> names an address; use it as a
      jump target or to load a data address with <code>la</code>. Enable <em>Start at global main</em> in Settings to begin at <code>main</code> instead
      of the first instruction.
    </p>
    <h2>Registers</h2>
    <p>
      There are 32 integer registers <code>x0–x31</code> with ABI names: <code>zero</code> (always 0), <code>ra</code> (return address), <code>sp</code>
      (stack pointer), <code>a0–a7</code> (arguments / results), <code>t0–t6</code> (temporaries) and <code>s0–s11</code> (saved). Floating-point
      registers are <code>f0–f31</code> (<code>ft*</code>, <code>fa*</code>, <code>fs*</code>).
    </p>
    <h2>Pseudo-instructions</h2>
    <p>
      Instructions tagged <em>pseudo</em> in the reference (like <code>li</code>, <code>la</code>, <code>mv</code>, <code>j</code>) are conveniences that the assembler
      expands into one or more real instructions. The instruction view shows both the expansion and your original line.
    </p>
    <h2>System calls</h2>
    <p>
      Programs talk to the outside world with <code>ecall</code>. Put the service number in <code>a7</code>, arguments in <code>a0–a2</code> (or <code>fa0</code> for floats),
      then run <code>ecall</code>; results come back in <code>a0</code> (or <code>fa0</code>). See <strong>System calls</strong> for the full list.
    </p>
    <h2>Comments and strings</h2>
    <p>
      <code>#</code> starts a comment. Strings use <code>.string</code> / <code>.asciz</code> (NUL-terminated) or <code>.ascii</code>; the escapes <code>\\n</code>, <code>\\t</code>,
      <code>\\"</code> and <code>\\\\</code> work.
    </p>
  </Page>
)

const Debugging = (
  <Page title="Debugging" lead="Step through a program, set breakpoints, and undo steps while watching state change.">
    <h2>Stepping</h2>
    <ul>
      <li><Kbd>F7</Kbd> runs a single instruction; the next instruction to execute is highlighted in the Execute tab and its source line in the editor.</li>
      <li><Kbd>F8</Kbd> steps <em>back</em>, undoing the last instruction&apos;s effect on registers, memory and CSRs. Only a limited history is kept.</li>
      <li><Kbd>F5</Kbd> runs continuously; <Kbd>F9</Kbd> pauses where it is, <Kbd>F10</Kbd> stops, <Kbd>F6</Kbd> resets to the start.</li>
    </ul>
    <h2>Breakpoints</h2>
    <p>
      In the Execute tab, click the dot column next to an instruction to toggle a breakpoint on its source line. Running stops <em>before</em>
      that instruction executes. Breakpoints survive re-assembling as long as the line numbers are unchanged; clear them all from the file menu.
    </p>
    <h2>Inspecting state</h2>
    <ul>
      <li>Registers that changed in the last step are highlighted. Switch the display between hex, signed and unsigned.</li>
      <li>The Memory panel can jump to the text, data, heap or stack segment and shows words as hex or decimal.</li>
      <li>Click a row in the Execute tab to jump to its line in the editor.</li>
    </ul>
    <h2>Console input</h2>
    <p>
      When a program reads input (for example <code>ReadInt</code> or <code>ReadString</code>) it waits; type into the console input box and press Enter.
    </p>
    <h2>Stale code</h2>
    <p>If you edit the source after assembling, the Execute tab is marked stale — assemble again (<Kbd>F3</Kbd>) to run the new code.</p>
  </Page>
)

function About() {
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    api.info().then((i) => setVersion(i.version)).catch(() => {})
  }, [])
  return (
  <Page title="About" lead="A browser interface for RARS — the RISC-V Assembler and Runtime Simulator.">
    <div className="my-4 flex items-center gap-4 rounded-lg border bg-muted/40 p-4">
      <Logo className="size-16 shrink-0" />
      <div>
        <p className="text-lg font-semibold">RARS Web</p>
        <p className="text-sm text-muted-foreground">Simulator version {version ?? '…'} · React + shadcn/ui front end</p>
      </div>
    </div>
    <h2>What this is</h2>
    <p>
      This UI runs in the browser while the simulation itself is the original Java backend: your program is assembled and executed by the same
      RARS engine as the desktop app, and the page talks to it over a small local HTTP API.
    </p>
    <h2>Links</h2>
    <ul>
      <li><a href="https://github.com/MartianInGreen/rars/tree/web-ui">This web UI — source and issues</a></li>
      <li><a href="https://github.com/TheThirdOne/rars">RARS — the original simulator</a></li>
      <li><a href="https://github.com/TheThirdOne/rars/wiki">RARS wiki</a></li>
      <li><a href="https://riscv.org/technical/specifications/">RISC-V specifications</a></li>
    </ul>
    <h2>Credits &amp; license</h2>
    <p>
      RARS is developed by Benjamin Landers and contributors, and is based on MARS by Pete Sanderson and Kenneth Vollmar
      (Copyright © 2003–2013). Both are released under the MIT License. See Acknowledgements for the full list of contributors.
    </p>
    <h2>Running it yourself</h2>
    <pre>{`./run-web.sh --port 8080
# behind a reverse proxy / public URL:
./run-web.sh --allow-host my-host.example.com`}</pre>
    <p>The simulator can read and write files on the machine it runs on (file ecalls), so don&apos;t expose it to people you don&apos;t trust.</p>
  </Page>
  )
}

type Entry = { id: string; label: string; icon: typeof BookOpen; group: string; node?: ReactNode; doc?: string }

const ENTRIES: Entry[] = [
  { id: 'quick', label: 'Quick start', icon: Rocket, group: 'Guide', node: QuickStart },
  { id: 'concepts', label: 'Programs & ecalls', icon: Layers, group: 'Guide', node: Concepts },
  { id: 'about', label: 'About', icon: Info, group: 'Guide', node: <About /> },
  { id: 'intro', label: 'Original intro', icon: BookOpen, group: 'Guide', doc: 'intro' },
  { id: 'debugging', label: 'Debugging', icon: Bug, group: 'Guide', node: Debugging },
  { id: 'macros', label: 'Macros', icon: Wrench, group: 'Guide', doc: 'macros' },
  { id: 'exceptions', label: 'Exceptions', icon: TriangleAlert, group: 'Guide', doc: 'exceptions' },
  { id: 'ins', label: 'Instructions', icon: Cog, group: 'Reference' },
  { id: 'dir', label: 'Directives', icon: ListTree, group: 'Reference' },
  { id: 'sys', label: 'System calls', icon: Zap, group: 'Reference' },
  { id: 'syscall-notes', label: 'Syscall details', icon: FileText, group: 'Reference', doc: 'syscall-notes' },
  { id: 'tools', label: 'Tools', icon: Hammer, group: 'More', doc: 'tools' },
  { id: 'command', label: 'Command line', icon: Terminal, group: 'More', doc: 'command' },
  { id: 'limits', label: 'Limits', icon: TriangleAlert, group: 'More', doc: 'limits' },
  { id: 'history', label: 'Release history', icon: History, group: 'More', doc: 'history' },
  { id: 'bugs', label: 'Bugs & feedback', icon: Bug, group: 'More', doc: 'bugs' },
  { id: 'ack', label: 'Acknowledgements', icon: Heart, group: 'More', doc: 'acknowledgements' },
]

function Loading({ ready }: { ready: boolean }) {
  return ready ? null : <p className="p-4 text-sm text-muted-foreground">Loading…</p>
}

function Count({ n }: { n: number }) {
  return <span className="text-xs text-muted-foreground">{n} shown</span>
}

export function HelpDialog() {
  const { reference, loadReference } = useSimulator()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState('quick')
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const [kind, setKind] = useState<'all' | 'basic' | 'pseudo'>('all')

  const instructions = useMemo(
    () =>
      (reference?.instructions ?? [])
        .filter((i) => kind === 'all' || i.kind === kind)
        .filter((i) => !needle || i.name.toLowerCase().includes(needle) || i.description.toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [reference, needle, kind],
  )
  const directives = useMemo(
    () =>
      (reference?.directives ?? [])
        .filter((d) => !needle || d.name.toLowerCase().includes(needle) || d.description.toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [reference, needle],
  )
  const syscalls = useMemo(
    () =>
      (reference?.syscalls ?? [])
        .filter(
          (s) =>
            !needle ||
            s.name.toLowerCase().includes(needle) ||
            String(s.number) === needle ||
            plain(s.description).toLowerCase().includes(needle),
        )
        .sort((a, b) => a.number - b.number),
    [reference, needle],
  )

  const entry = ENTRIES.find((e) => e.id === page) ?? ENTRIES[0]
  const searchable = entry.id === 'ins' || entry.id === 'dir' || entry.id === 'sys'
  const groups = [...new Set(ENTRIES.map((e) => e.group))]

  const go = (id: string) => {
    setPage(id)
    setQ('')
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) void loadReference()
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              render={
                <Button variant="ghost" size="icon" aria-label="Help">
                  <BookOpen />
                </Button>
              }
            />
          }
        />
        <TooltipContent>Help &amp; reference</TooltipContent>
      </Tooltip>
      <DialogContent className="flex h-[85vh] max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogHeader className="border-b px-5 py-3">
          <DialogTitle>Help</DialogTitle>
          <DialogDescription>Guides and a searchable reference for the RISC-V instruction set, directives and system calls.</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1">
          <nav className="hidden w-52 shrink-0 overflow-y-auto border-r bg-muted/30 p-2 sm:block">
            {groups.map((g) => (
              <div key={g} className="mb-3">
                <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g}</p>
                {ENTRIES.filter((e) => e.group === g).map((e) => (
                  <button
                    key={e.id}
                    onClick={() => go(e.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent',
                      page === e.id && 'bg-accent font-medium',
                    )}
                  >
                    <e.icon className="size-4 shrink-0 text-muted-foreground" />
                    {e.label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col">
            <select
              className="m-2 rounded-md border bg-background p-1.5 text-sm sm:hidden"
              value={page}
              onChange={(e) => go(e.target.value)}
            >
              {ENTRIES.map((e) => (
                <option key={e.id} value={e.id}>{e.group}: {e.label}</option>
              ))}
            </select>
            {searchable && (
              <div className="flex items-center gap-2 border-b p-3">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    className="pl-8"
                    placeholder={entry.id === 'sys' ? 'Search by name or number, e.g. print, 4…' : 'Search, e.g. addi, branch, shift…'}
                    autoFocus
                  />
                </div>
                {entry.id === 'ins' && (
                  <div className="flex gap-1">
                    {(['all', 'basic', 'pseudo'] as const).map((k) => (
                      <Button key={k} size="sm" variant={kind === k ? 'secondary' : 'ghost'} onClick={() => setKind(k)}>
                        {k === 'all' ? 'All' : k === 'basic' ? 'Basic' : 'Pseudo'}
                      </Button>
                    ))}
                  </div>
                )}
                <Count n={entry.id === 'ins' ? instructions.length : entry.id === 'dir' ? directives.length : syscalls.length} />
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto">
              {entry.node && <div className="mx-auto max-w-3xl p-6">{entry.node}</div>}
              {entry.doc && (
                <div className="mx-auto max-w-3xl p-6">
                  <Doc topic={entry.doc} />
                </div>
              )}
              {entry.id === 'ins' && (
                <>
                  <Loading ready={!!reference} />
                  <ul className="divide-y">
                    {instructions.map((i, idx) => (
                      <li key={idx} className="px-5 py-2.5">
                        <div className="flex items-center gap-2">
                          <code className="font-mono text-sm font-semibold">{i.format || i.name}</code>
                          {i.kind === 'pseudo' && <Badge variant="secondary">pseudo</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground">{i.description}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {entry.id === 'dir' && (
                <>
                  <Loading ready={!!reference} />
                  <ul className="divide-y">
                    {directives.map((d) => (
                      <li key={d.name} className="px-5 py-2.5">
                        <code className="font-mono text-sm font-semibold">{d.name}</code>
                        <p className="text-xs text-muted-foreground">{plain(d.description)}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {entry.id === 'sys' && (
                <>
                  <Loading ready={!!reference} />
                  <ul className="divide-y">
                    {syscalls.map((s) => (
                      <li key={s.number} className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono">{s.number}</Badge>
                          <span className="text-sm font-semibold">{s.name}</span>
                        </div>
                        <p className="mt-1 text-sm">{plain(s.description)}</p>
                        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          <dt className="font-medium">Inputs</dt>
                          <dd className="whitespace-pre-line font-mono">{plain(s.inputs) || '—'}</dd>
                          <dt className="font-medium">Outputs</dt>
                          <dd className="whitespace-pre-line font-mono">{plain(s.outputs) || '—'}</dd>
                        </dl>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
