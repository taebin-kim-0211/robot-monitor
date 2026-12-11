// Rank only complete, comparable subsector returns for the chosen date range.
export function rankOverviewSeries(series) {
  return series.filter(s=>!s.reference&&!s.benchmark&&Number.isFinite(s.return))
    .sort((a,b)=>b.return-a.return||a.id.localeCompare(b.id));
}

// Index groups contain historical `bars` arrays; only an explicit display flag
// requests columns. Otherwise both index and market-cap series are lines.
export const isBarSeries=series=>series.bars===true;
