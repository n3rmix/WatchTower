const DAY = 86400000;

export function project(snapshot, now) {
  const year = new Date(now).getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const elapsed = start => Math.max(0, (now - start) / DAY);
  const reference = item => item && ({
    ...item, stale: item.stale || now - Date.parse(item.retrieved_at) > 7200000,
  });
  const conflicts = snapshot.conflicts.map(c => {
    const days = elapsed(Date.parse(c.snap_date));
    return {
      id: c.id, name: c.name, flag: c.flag, color: c.color, region: c.region,
      source: c.source, sourceUrl: c.source_url, note: c.note,
      childSource: c.child_source, childSourceUrl: c.child_source_url,
      snapDate: c.snap_date, baseCumulative: c.base_cumulative,
      dailyRate: c.daily_rate, childDailyRate: c.child_daily_rate, childDeaths: c.child_deaths,
      currentDeaths: c.base_cumulative + Math.floor(days * c.daily_rate),
      currentChildDeaths: c.child_deaths + Math.floor(days * c.child_daily_rate),
      ytd: Math.floor(elapsed(Math.max(yearStart, Date.parse(c.start_date))) * c.daily_rate),
      startDateFormatted: new Date(c.start_date).toLocaleDateString('en-GB', {
        year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
      }),
      reference: reference(c.reference), civilianReference: reference(c.civilian_reference),
    };
  });
  const sum = field => conflicts.reduce((n, c) => n + c[field], 0);
  return {
    conflicts, year, ytdDeaths: sum('ytd'), totalDeaths: sum('currentDeaths'),
    totalChildDeaths: sum('currentChildDeaths'), childDailyRateTotal: sum('childDailyRate'),
    staleCount: conflicts.flatMap(c => [c.reference, c.civilianReference]).filter(r => r?.stale).length,
  };
}
