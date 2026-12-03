import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { stockEngine, type EngineSummary } from '../../api/stockEngine';

// Stock Engine card: tested 1-2 day ranges, the 20-day cone, chart levels with calibrated odds and
// the relative rank, read from the owner's local Stock Engine (uv run spe serve). Hidden for everyone
// else: it only renders when the engine answers on this PC.

const usd = (x: number | null | undefined) =>
  x == null || !Number.isFinite(x) ? '—' : `$${x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (x: number | null | undefined, signed = false) =>
  x == null || !Number.isFinite(x) ? '—' : `${signed && x > 0 ? '+' : ''}${(x * 100).toFixed(signed ? 1 : 0)}%`;

const label: CSSProperties = { margin: '0 0 4px', fontSize: 11, fontWeight: 700, color: 'var(--text-tertiary)', letterSpacing: '0.08em', textTransform: 'uppercase' };
const muted: CSSProperties = { margin: 0, fontSize: 12, color: 'var(--text-secondary)' };
const cell: CSSProperties = { padding: '6px 8px', fontSize: 12, borderTop: '1px solid var(--border-subtle)', color: 'var(--text-primary)' };
const head: CSSProperties = { ...cell, color: 'var(--text-tertiary)', fontWeight: 600, borderTop: 'none' };

export function StockEnginePanel({ symbol }: { symbol: string }) {
  const [state, setState] = useState<'off' | 'unpaired' | 'paired'>('off');
  const [data, setData] = useState<EngineSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    try {
      if (new URLSearchParams(window.location.search).get('engine') === '1') stockEngine.want(true);
    } catch { /* ignore */ }
    stockEngine.status(stockEngine.wanted() ? 30_000 : 1000).then((s) => { if (!cancelled) setState(s); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (state !== 'paired') return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    stockEngine.summary(symbol)
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e: unknown) => { if (!cancelled) { setData(null); setError(e instanceof Error ? e.message : 'unavailable'); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [state, symbol]);

  const pair = useCallback(() => {
    const t = window.prompt('Paste the pairing token printed by Stock Engine (uv run spe serve):');
    if (!t?.trim()) return;
    stockEngine.pair(t);
    stockEngine.status(5000).then(setState);
  }, []);

  if (state === 'off') return null;

  return (
    <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', borderRadius: 18, padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
        <div>
          <p style={label}>Stock Engine (your PC)</p>
          <p style={muted}>Tested price ranges and chart levels for {symbol}, from your local Stock Engine</p>
        </div>
        {state === 'unpaired' && (
          <button type="button" onClick={pair}
            style={{ marginLeft: 'auto', fontSize: 11, padding: '3px 8px', borderRadius: 6, cursor: 'pointer', background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', color: 'var(--text-secondary)' }}>
            Pair Stock Engine
          </button>
        )}
      </div>

      {state === 'unpaired' && <p style={muted}>Stock Engine is running on this PC. Click <b>Pair Stock Engine</b> and paste the token it printed.</p>}
      {state === 'paired' && loading && <p style={muted}>Loading Stock Engine read for {symbol}…</p>}
      {state === 'paired' && error && (
        <p style={muted}>{error.includes('No data') ? `Stock Engine doesn't cover ${symbol} yet.` : `Stock Engine: ${error}`}</p>
      )}

      {state === 'paired' && data && !loading && (Date.now() - new Date(`${data.as_of}T21:00:00Z`).getTime()) / 864e5 > 3 && (
        <p style={{ ...muted, marginBottom: 10, color: '#c98500' }}>
          ⚠ Stock Engine's data is from the {data.as_of} close. Run <b>Daily forecast</b> in Stock Engine to refresh it.
        </p>
      )}

      {state === 'paired' && data && !loading && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            {data.ranges_next_closes.map((r) => (
              <div key={r.for_close_on} style={{ background: 'var(--bg-elevated)', borderRadius: 12, padding: '10px 12px' }}>
                <p style={{ ...muted, fontSize: 11 }}>Close on {r.for_close_on} · 70% range</p>
                <p style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{usd(r.range70[0])} – {usd(r.range70[1])}</p>
                <p style={{ ...muted, fontSize: 11 }}>90%: {usd(r.range90[0])} – {usd(r.range90[1])}{r.earnings_in_window ? ' · earnings' : ''}</p>
              </div>
            ))}
            <div style={{ background: 'var(--bg-elevated)', borderRadius: 12, padding: '10px 12px' }}>
              <p style={{ ...muted, fontSize: 11 }}>Next {data.cone.horizon_days} trading days · middle 50%</p>
              <p style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{usd(data.cone.p25)} – {usd(data.cone.p75)}</p>
              <p style={{ ...muted, fontSize: 11 }}>90%: {usd(data.cone.p5)} – {usd(data.cone.p95)} · no up/down bias</p>
            </div>
            {data.relative_rank_20d && (
              <div style={{ background: 'var(--bg-elevated)', borderRadius: 12, padding: '10px 12px' }}>
                <p style={{ ...muted, fontSize: 11 }}>Relative rank, 20 days</p>
                <p style={{ margin: '4px 0 0', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>#{data.relative_rank_20d.position} of {data.relative_rank_20d.of}</p>
                <p style={{ ...muted, fontSize: 11 }}>quintile {data.relative_rank_20d.quintile} · research only (failed its test)</p>
              </div>
            )}
          </div>

          {data.levels.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {['Level', 'Type', 'Distance', `Chance of reaching (${data.cone.horizon_days}d)`, 'Why it matters'].map((h) => (
                      <th key={h} style={{ ...head, textAlign: 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.levels.map((lv) => (
                    <tr key={`${lv.kind}-${lv.price}`}>
                      <td style={cell}>{usd(lv.price)}</td>
                      <td style={{ ...cell, color: lv.kind === 'support' ? '#1baf7a' : '#eb6834' }}>{lv.kind}</td>
                      <td style={cell}>{pct(lv.distance_pct, true)}</td>
                      <td style={cell}>{pct(lv.p_reach)}</td>
                      <td style={{ ...cell, color: 'var(--text-secondary)' }}>{lv.why}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.patterns.length > 0 && (
            <p style={muted}>
              Chart patterns: {data.patterns.map((p) => `${p.name} (${p.leans}, ${p.status}, target ${usd(p.target)})`).join('; ')}.
              {' '}Patterns showed no edge over random days in testing.
            </p>
          )}

          <p style={{ ...muted, fontSize: 11 }}>
            As of {data.as_of} close. Ranges and level odds are tested out-of-sample (2017–2025) and calibrated; direction
            calls and chart patterns failed their tests. Research, not investment advice.
          </p>
        </div>
      )}
    </div>
  );
}
