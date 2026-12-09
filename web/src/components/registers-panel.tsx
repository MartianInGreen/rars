import { useMemo } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePersistent } from '@/hooks/use-persistent'
import { useSimulator } from '@/hooks/use-simulator'
import { bitsToDouble, bitsToFloat, fmtFloat, fmtInt, hex32, toBits, type NumberFormat } from '@/lib/format'
import { cn } from '@/lib/utils'

const HIGHLIGHT = 'bg-amber-400/25 text-foreground dark:bg-amber-400/20'

function Row({ children, changed }: { children: React.ReactNode; changed?: boolean }) {
  return (
    <tr className={cn('border-b border-border/50 transition-colors hover:bg-muted/50', changed && HIGHLIGHT)}>
      {children}
    </tr>
  )
}

export function RegistersPanel() {
  const { machine, changed } = useSimulator()
  const [tab, setTab] = usePersistent<string>('rars.regtab', 'int')
  const [fmt, setFmt] = usePersistent<NumberFormat>('rars.fmt', 'hex')
  const xlen: 32 | 64 = machine?.rv64 ? 64 : 32

  const pcRow = useMemo(() => machine?.pc ?? '0', [machine?.pc])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-2 py-1.5">
        <span className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Registers</span>
        <ToggleGroup
          value={[fmt]}
          onValueChange={(v) => v[0] && setFmt(v[0] as NumberFormat)}
          variant="outline"
          size="sm"
          spacing={0}
        >
          <ToggleGroupItem value="hex">Hex</ToggleGroupItem>
          <ToggleGroupItem value="signed">Int</ToggleGroupItem>
          <ToggleGroupItem value="unsigned">Uint</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="min-h-0 flex-1 gap-0">
        <TabsList variant="line" className="w-full justify-start rounded-none border-b px-2">
          <TabsTrigger value="int" className="flex-none px-3">Integer</TabsTrigger>
          <TabsTrigger value="float" className="flex-none px-3">Float</TabsTrigger>
          <TabsTrigger value="csr" className="flex-none px-3">CSR</TabsTrigger>
        </TabsList>

        <TabsContent value="int" className="min-h-0 overflow-auto">
          <table className="w-full font-mono text-xs">
            <tbody>
              <Row changed={changed.has('pc')}>
                <td className="px-3 py-1 font-semibold">pc</td>
                <td className="px-1 text-muted-foreground">—</td>
                <td className="px-3 py-1 text-right tabular-nums">
                  {fmt === 'hex' ? hex32(pcRow, xlen / 4) : fmtInt(pcRow, xlen, fmt)}
                </td>
              </Row>
              {machine?.registers.map((r) => (
                <Row key={r.n} changed={changed.has(`x:${r.name}`)}>
                  <td className="px-3 py-1 font-semibold">{r.name}</td>
                  <td className="px-1 text-muted-foreground">x{r.n}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{fmtInt(r.v, xlen, fmt)}</td>
                </Row>
              ))}
            </tbody>
          </table>
          {!machine && <Empty />}
        </TabsContent>

        <TabsContent value="float" className="min-h-0 overflow-auto">
          <table className="w-full font-mono text-xs">
            <thead className="sticky top-0 bg-background text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-1 text-left font-medium">Reg</th>
                <th className="px-1 py-1 text-right font-medium">Raw</th>
                <th className="px-1 py-1 text-right font-medium">Float</th>
                <th className="px-3 py-1 text-right font-medium">Double</th>
              </tr>
            </thead>
            <tbody>
              {machine?.fregisters.map((r) => {
                const bits = toBits(r.v, 64)
                return (
                  <Row key={r.n} changed={changed.has(`f:${r.name}`)}>
                    <td className="px-3 py-1 font-semibold">{r.name}</td>
                    <td className="px-1 text-right tabular-nums">{bits.toString(16).padStart(16, '0')}</td>
                    <td className="px-1 text-right tabular-nums">{fmtFloat(bitsToFloat(bits))}</td>
                    <td className="px-3 text-right tabular-nums">{fmtFloat(bitsToDouble(bits))}</td>
                  </Row>
                )
              })}
            </tbody>
          </table>
          {!machine && <Empty />}
        </TabsContent>

        <TabsContent value="csr" className="min-h-0 overflow-auto">
          <table className="w-full font-mono text-xs">
            <tbody>
              {machine?.csrs.map((r) => (
                <Row key={r.n} changed={changed.has(`c:${r.name}`)}>
                  <td className="px-3 py-1 font-semibold">{r.name}</td>
                  <td className="px-1 text-muted-foreground">0x{r.n.toString(16).padStart(3, '0')}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{fmtInt(r.v, xlen, fmt)}</td>
                </Row>
              ))}
            </tbody>
          </table>
          {!machine && <Empty />}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Empty() {
  return <p className="p-4 text-center text-xs text-muted-foreground">Assemble a program to see register values.</p>
}
