// Rank only complete, comparable subsector returns for the chosen date range.
export function rankOverviewSeries(series) {
  return series.filter(s=>!s.reference&&!s.benchmark&&Number.isFinite(s.return))
    .sort((a,b)=>b.return-a.return||a.id.localeCompare(b.id));
}
