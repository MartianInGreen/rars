import type {
  AssembleResult,
  MachineState,
  MemoryResult,
  Options,
  Reference,
} from './types'

export class ApiError extends Error {}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  })
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `${res.status} ${res.statusText}`
    throw new ApiError(msg)
  }
  return data as T
}

export const api = {
  info: () => call<{ version: string; options: Options }>('GET', '/info'),
  reference: () => call<Reference>('GET', '/reference'),
  help: (topic: string) => call<{ html: string }>('GET', `/help/${encodeURIComponent(topic)}`),
  examples: () => call<string[]>('GET', '/examples'),
  example: (name: string) =>
    call<{ name: string; source: string }>('GET', `/examples/${encodeURIComponent(name)}`),
  options: (o: Partial<Options>) => call<{ options: Options }>('POST', '/options', o),
  assemble: (source: string) => call<AssembleResult>('POST', '/assemble', { source }),
  state: (since: number) => call<MachineState>('GET', `/state?since=${since}`),
  run: (breakpoints: number[], since: number) =>
    call<MachineState>('POST', '/run', { breakpoints, since, wait: 150 }),
  step: (count: number, since: number) => call<MachineState>('POST', '/step', { count, since }),
  back: () => call<MachineState>('POST', '/back'),
  pause: () => call<MachineState>('POST', '/pause'),
  stop: () => call<MachineState>('POST', '/stop'),
  reset: () => call<MachineState>('POST', '/reset'),
  input: (text: string, since: number) => call<MachineState>('POST', '/input', { text, since }),
  memory: (address: string, words: number) =>
    call<MemoryResult>('GET', `/memory?address=${address}&words=${words}`),
}
