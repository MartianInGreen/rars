export type Status = 'EMPTY' | 'READY' | 'RUNNING' | 'PAUSED' | 'TERMINATED'

export interface Reg {
  n: number
  name: string
  /** signed decimal string of the register contents (up to 64 bits) */
  v: string
}

export interface ConsoleChunk {
  stream: 'stdout' | 'stderr' | 'stdin' | 'system'
  text: string
}

export interface MachineState {
  status: Status
  stopReason: string | null
  error: string | null
  exitCode: number
  awaitingInput: boolean
  version: number
  rv64: boolean
  canStepBack: boolean
  pc: string
  registers: Reg[]
  fregisters: Reg[]
  csrs: Reg[]
  console: ConsoleChunk[]
  consoleSize: number
}

export interface ListingRow {
  address: string
  code: string
  basic: string
  source: string
  line: number
}

export interface Label {
  name: string
  address: string
  data: boolean
}

export interface Message {
  line: number
  column: number
  warning: boolean
  message: string
}

export interface Layout {
  text: string
  data: string
  externBase: string
  heap: string
  gp: string
  sp: string
  stackBase: string
  kernel: string
  mmio: string
}

export interface Options {
  rv64: boolean
  pseudo: boolean
  startAtMain: boolean
  selfModifying: boolean
  warningsAreErrors: boolean
}

export interface AssembleResult {
  ok: boolean
  messages: Message[]
  options: Options
  listing?: ListingRow[]
  labels?: Label[]
  layout?: Layout
  state?: MachineState
}

export interface MemoryResult {
  address: string
  words: (number | null)[]
}

export interface InstructionRef {
  name: string
  format: string
  description: string
  kind: 'basic' | 'pseudo'
}

export interface SyscallRef {
  number: number
  name: string
  description: string
  inputs: string
  outputs: string
}

export interface DirectiveRef {
  name: string
  description: string
}

export interface Reference {
  instructions: InstructionRef[]
  syscalls: SyscallRef[]
  directives: DirectiveRef[]
}
