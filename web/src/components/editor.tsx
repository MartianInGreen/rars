import { useEffect, useRef } from 'react'
import { autocompletion, closeBrackets, completionKeymap, type CompletionContext } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  HighlightStyle,
  StreamLanguage,
  bracketMatching,
  syntaxHighlighting,
  type StreamParser,
} from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { EditorState, RangeSet, StateEffect, StateField, type Extension } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  GutterMarker,
  type DecorationSet,
  drawSelection,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { Message } from '@/lib/types'

// ---------------------------------------------------------------- language
const REG =
  /^(?:x(?:[12]?\d|3[01])|zero|ra|sp|gp|tp|fp|t[0-6]|s(?:\d|1[01])|a[0-7]|f(?:[12]?\d|3[01])|f[tsa]\d{1,2})(?![\w.$])/

interface AsmState {
  instr: boolean
}

const riscv: StreamParser<AsmState> = {
  name: 'riscv-asm',
  startState: () => ({ instr: false }),
  token(stream, state) {
    if (stream.sol()) state.instr = false
    if (stream.eatSpace()) return null
    if (stream.match('#')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string'
    if (stream.match(/^'(?:[^'\\]|\\.)'/)) return 'string'
    if (stream.match(/^[A-Za-z_$][\w.$]*(?=\s*:)/)) {
      return 'typeName' // label definition
    }
    if (stream.match(':')) return 'punctuation'
    if (stream.match(/^\.[A-Za-z_]\w*/)) {
      state.instr = true
      return 'meta' // directive
    }
    if (stream.match(/^[-+]?(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?)/)) return 'number'
    if (stream.match(REG)) return 'variableName'
    if (stream.match(/^[A-Za-z_$][\w.$]*/)) {
      if (!state.instr) {
        state.instr = true
        return 'keyword' // mnemonic
      }
      return 'labelName' // label reference
    }
    stream.next()
    return 'punctuation'
  },
}

const riscvLanguage = StreamLanguage.define(riscv)

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--rv-instr)', fontWeight: '600' },
  { tag: tags.meta, color: 'var(--rv-directive)' },
  { tag: tags.typeName, color: 'var(--rv-label)', fontWeight: '600' },
  { tag: tags.labelName, color: 'var(--rv-labelref)' },
  { tag: tags.number, color: 'var(--rv-number)' },
  { tag: tags.string, color: 'var(--rv-string)' },
  { tag: tags.variableName, color: 'var(--rv-reg)' },
  { tag: tags.comment, color: 'var(--rv-comment)', fontStyle: 'italic' },
  { tag: tags.punctuation, color: 'var(--muted-foreground)' },
])

// ---------------------------------------------------------------- marks (breakpoints, pc, errors)
const setBreakpoints = StateEffect.define<ReadonlySet<number>>()
const setMarks = StateEffect.define<{ current: number | null; errors: Message[] }>()

class BreakpointMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('div')
    el.className = 'cm-bp-dot'
    return el
  }
}
const bpMarker = new BreakpointMarker()

const breakpointField = StateField.define<ReadonlySet<number>>({
  create: () => new Set(),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setBreakpoints)) return e.value
    return value
  },
})

const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (!e.is(setMarks)) continue
      const doc = tr.state.doc
      const ranges: { from: number; deco: Decoration }[] = []
      const lineAt = (n: number) => (n >= 1 && n <= doc.lines ? doc.line(n) : null)
      for (const m of e.value.errors) {
        const line = lineAt(m.line)
        if (!line) continue
        ranges.push({
          from: line.from,
          deco: Decoration.line({
            class: m.warning ? 'cm-warn-line' : 'cm-error-line',
            attributes: { title: m.message },
          }),
        })
      }
      if (e.value.current != null) {
        const line = lineAt(e.value.current)
        if (line) ranges.push({ from: line.from, deco: Decoration.line({ class: 'cm-pc-line' }) })
      }
      ranges.sort((a, b) => a.from - b.from)
      deco = RangeSet.of(ranges.map((r) => r.deco.range(r.from)), true)
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})

const baseTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--background)', color: 'var(--foreground)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', fontSize: '13px', lineHeight: '1.55' },
  '.cm-content': { caretColor: 'var(--foreground)', padding: '6px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--foreground)' },
  '.cm-gutters': {
    backgroundColor: 'var(--background)',
    color: 'var(--muted-foreground)',
    borderRight: '1px solid var(--border)',
  },
  '.cm-activeLine': { backgroundColor: 'color-mix(in oklch, var(--muted) 55%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'color-mix(in oklch, var(--muted) 55%, transparent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklch, var(--primary) 22%, transparent)',
  },
  '.cm-bp-gutter': { width: '16px', cursor: 'pointer' },
  '.cm-bp-gutter .cm-gutterElement': { display: 'flex', alignItems: 'center', justifyContent: 'center' },
  '.cm-tooltip': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    border: '1px solid var(--border)',
    borderRadius: '8px',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'var(--accent)',
    color: 'var(--accent-foreground)',
  },
  '.cm-panels': { backgroundColor: 'var(--card)', color: 'var(--card-foreground)' },
})

// ---------------------------------------------------------------- autocomplete
const DIRECTIVES = [
  '.text', '.data', '.globl', '.global', '.align', '.balign', '.space', '.byte', '.half', '.word', '.dword',
  '.float', '.double', '.string', '.ascii', '.asciz', '.eqv', '.macro', '.end_macro', '.include', '.section',
  '.equ', '.set', '.extern',
]
const REGISTERS = [
  'zero', 'ra', 'sp', 'gp', 'tp', 'fp', ...[0, 1, 2, 3, 4, 5, 6].map((i) => `t${i}`),
  ...Array.from({ length: 12 }, (_, i) => `s${i}`), ...Array.from({ length: 8 }, (_, i) => `a${i}`),
  ...Array.from({ length: 12 }, (_, i) => `ft${i}`), ...Array.from({ length: 12 }, (_, i) => `fs${i}`),
  ...Array.from({ length: 8 }, (_, i) => `fa${i}`),
]

function completionSource(mnemonics: () => string[]) {
  return (ctx: CompletionContext) => {
    const word = ctx.matchBefore(/[.\w$]*/)
    if (!word || (word.from === word.to && !ctx.explicit)) return null
    const line = ctx.state.doc.lineAt(ctx.pos)
    const before = line.text.slice(0, word.from - line.from).replace(/#.*$/, '')
    const atInstr = /^\s*(?:[\w.$]+:\s*)*$/.test(before)
    if (atInstr) {
      return {
        from: word.from,
        options: [
          ...mnemonics().map((label) => ({ label, type: 'keyword' })),
          ...DIRECTIVES.map((label) => ({ label, type: 'keyword', boost: -1 })),
        ],
        validFor: /^[.\w$]*$/,
      }
    }
    const labels = new Set<string>()
    for (const m of ctx.state.doc.toString().matchAll(/^\s*([A-Za-z_$][\w.$]*):/gm)) labels.add(m[1])
    return {
      from: word.from,
      options: [
        ...REGISTERS.map((label) => ({ label, type: 'variable' })),
        ...[...labels].map((label) => ({ label, type: 'class', boost: 1 })),
      ],
      validFor: /^[.\w$]*$/,
    }
  }
}

// ---------------------------------------------------------------- component
interface Props {
  value: string
  onChange: (v: string) => void
  breakpoints: ReadonlySet<number>
  onToggleBreakpoint: (line: number) => void
  currentLine: number | null
  messages: Message[]
  mnemonics: string[]
  /** line to scroll to (bumped with a counter so the same line can be revealed again) */
  reveal?: { line: number; n: number } | null
}

export function Editor({
  value,
  onChange,
  breakpoints,
  onToggleBreakpoint,
  currentLine,
  messages,
  mnemonics,
  reveal,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const onToggleRef = useRef(onToggleBreakpoint)
  const mnemonicsRef = useRef(mnemonics)
  onChangeRef.current = onChange
  onToggleRef.current = onToggleBreakpoint
  mnemonicsRef.current = mnemonics

  useEffect(() => {
    if (!host.current) return
    const extensions: Extension[] = [
      lineNumbers(),
      gutter({
        class: 'cm-bp-gutter',
        lineMarker(v, line) {
          const n = v.state.doc.lineAt(line.from).number
          return v.state.field(breakpointField).has(n) ? bpMarker : null
        },
        lineMarkerChange: (u) => u.transactions.some((t) => t.effects.some((e) => e.is(setBreakpoints))),
        initialSpacer: () => bpMarker,
        domEventHandlers: {
          mousedown(v, line) {
            onToggleRef.current(v.state.doc.lineAt(line.from).number)
            return true
          },
        },
      }),
      highlightActiveLineGutter(),
      history(),
      drawSelection(),
      bracketMatching(),
      closeBrackets(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      riscvLanguage,
      syntaxHighlighting(highlight),
      autocompletion({ override: [completionSource(() => mnemonicsRef.current)], icons: false }),
      keymap.of([...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      breakpointField,
      marksField,
      baseTheme,
      EditorState.tabSize.of(4),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) onChangeRef.current(u.state.doc.toString())
      }),
    ]
    const v = new EditorView({ state: EditorState.create({ doc: value, extensions }), parent: host.current })
    view.current = v
    return () => {
      v.destroy()
      view.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the editor is created once; props sync below
  }, [])

  // external document changes (open file, load example)
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
    }
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: setBreakpoints.of(breakpoints) })
  }, [breakpoints])

  useEffect(() => {
    view.current?.dispatch({ effects: setMarks.of({ current: currentLine, errors: messages }) })
  }, [currentLine, messages, value])

  useEffect(() => {
    const v = view.current
    if (!v || currentLine == null || currentLine > v.state.doc.lines) return
    v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(currentLine).from, { y: 'nearest', yMargin: 48 }) })
  }, [currentLine])

  useEffect(() => {
    const v = view.current
    if (!v || !reveal || reveal.line < 1 || reveal.line > v.state.doc.lines) return
    const pos = v.state.doc.line(reveal.line).from
    v.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
    v.focus()
  }, [reveal])

  return <div ref={host} className="h-full w-full overflow-hidden" />
}
