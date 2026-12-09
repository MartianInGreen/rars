export type NumberFormat = 'hex' | 'signed' | 'unsigned'

const mask32 = (1n << 32n) - 1n
const mask64 = (1n << 64n) - 1n

/** Parses the server's decimal string into a BigInt truncated to the machine width. */
export function toBits(v: string, xlen: 32 | 64): bigint {
  return BigInt(v) & (xlen === 64 ? mask64 : mask32)
}

export function fmtInt(v: string, xlen: 32 | 64, fmt: NumberFormat): string {
  const bits = toBits(v, xlen)
  switch (fmt) {
    case 'hex':
      return '0x' + bits.toString(16).padStart(xlen / 4, '0')
    case 'unsigned':
      return bits.toString(10)
    case 'signed':
      return BigInt.asIntN(xlen, bits).toString(10)
  }
}

export function hex32(n: number | bigint | string, pad = 8): string {
  return '0x' + (BigInt(n) & mask32).toString(16).padStart(pad, '0')
}

const buf = new DataView(new ArrayBuffer(8))

export function bitsToFloat(bits: bigint): number {
  buf.setUint32(0, Number(bits & mask32))
  return buf.getFloat32(0)
}

export function bitsToDouble(bits: bigint): number {
  buf.setBigUint64(0, bits & mask64)
  return buf.getFloat64(0)
}

export function fmtFloat(n: number): string {
  if (Number.isNaN(n)) return 'NaN'
  if (!Number.isFinite(n)) return n > 0 ? '+Inf' : '-Inf'
  if (n === 0) return Object.is(n, -0) ? '-0' : '0'
  const abs = Math.abs(n)
  if (abs >= 1e9 || abs < 1e-4) return n.toExponential(6)
  return String(Number(n.toPrecision(9)))
}

export function printableAscii(byte: number): string {
  return byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '·'
}
