// Browser side of the Stock Engine link. Stock Engine is a local Python app (uv run spe serve) that
// listens on 127.0.0.1 only and answers allowed sites that send its pairing token. Same pattern as
// claudeBridge.ts: nothing leaves this PC, and the panel only appears for people who run the engine.
//
//   if ((await stockEngine.status()) === 'paired') data = await stockEngine.summary('NVDA')

const ENGINE = 'http://127.0.0.1:8765'
const TOKEN_KEY = 'stock-engine-token'
const WANTED_KEY = 'stock-engine-wanted'
const LOCAL = { targetAddressSpace: 'loopback' } as RequestInit

export interface EngineLevel {
  price: number
  kind: 'support' | 'resistance'
  why: string
  distance_pct: number
  p_reach: number
  p_beyond_at_end: number
}

export interface EngineSummary {
  symbol: string
  as_of: string
  close: number
  atr: number
  ranges_next_closes: { for_close_on: string; h: number; range70: [number, number]; range90: [number, number]; earnings_in_window: boolean }[]
  cone: { horizon_days: number; p5: number; p25: number; p50: number; p75: number; p95: number; p_higher: number }
  levels: EngineLevel[]
  patterns: { name: string; leans: string; status: string; trigger: number; target: number; invalidation: number; p_target: number; track_record: { hit: number; random_baseline: number; p_value: number; cases: number } | null }[]
  relative_rank_20d: { position: number; of: number; quintile: number; hist_beat_rate: number | null; hist_mean_excess: number | null; status: string } | null
  metrics: { key: string; label: string; value: number | null; display: string; meaning: string }[]
  trust: Record<string, string>
}

const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}

const authHeaders = (): HeadersInit => ({ Authorization: `Bearer ${read(TOKEN_KEY)}` })
const cache = new Map<string, { at: number; data: EngineSummary }>()

export const stockEngine = {
  pair(t: string) {
    try {
      localStorage.setItem(TOKEN_KEY, t.trim())
    } catch {
      /* private mode */
    }
  },
  unpair() {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignore */
    }
  },
  /** Owner opted in on this browser (visit once with ?engine=1): wait for Chrome's local-network prompt. */
  wanted: () => read(WANTED_KEY) === '1',
  want(on: boolean) {
    try {
      if (on) localStorage.setItem(WANTED_KEY, '1')
      else localStorage.removeItem(WANTED_KEY)
    } catch {
      /* ignore */
    }
  },
  /** 'off' (not running / site not allowed), 'unpaired' (running, no valid token), or 'paired'. */
  async status(timeoutMs = 1000): Promise<'off' | 'unpaired' | 'paired'> {
    try {
      const h = await fetch(`${ENGINE}/api/health`, { ...LOCAL, signal: AbortSignal.timeout(timeoutMs) })
      if (!h.ok) return 'off'
      if (!read(TOKEN_KEY)) return 'unpaired'
      const p = await fetch(`${ENGINE}/api/stock/__ping__`, { ...LOCAL, headers: authHeaders(), signal: AbortSignal.timeout(timeoutMs) })
      return p.status === 401 ? 'unpaired' : 'paired'
    } catch {
      return 'off'
    }
  },
  /** Stock Engine's summary for a ticker (cached 10 minutes). Throws a readable error. */
  async summary(symbol: string, timeoutMs = 60_000): Promise<EngineSummary> {
    const key = symbol.toUpperCase()
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < 600_000) return hit.data
    const r = await fetch(`${ENGINE}/api/stock/${encodeURIComponent(key)}?h=20`, { ...LOCAL, headers: authHeaders(), signal: AbortSignal.timeout(timeoutMs) })
    const j = (await r.json().catch(() => ({}))) as EngineSummary & { error?: string }
    if (!r.ok) throw new Error(j.error ?? `Stock Engine answered ${r.status}`)
    cache.set(key, { at: Date.now(), data: j })
    return j
  },
  /** Summary if the engine is paired and has this ticker, else null; never throws (for adding to AI context). */
  async summaryIfAvailable(symbol: string): Promise<EngineSummary | null> {
    try {
      if ((await this.status(800)) !== 'paired') return null
      return await this.summary(symbol, 30_000)
    } catch {
      return null
    }
  },
}
