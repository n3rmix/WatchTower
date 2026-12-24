import { project } from './projections';

function model(at, overrides = {}) {
  return project({ conflicts: [{
    start_date: '2022-02-24', snap_date: '2026-04-01T00:00:00Z',
    daily_rate: 220, base_cumulative: 258000, child_deaths: 860, child_daily_rate: 0.57,
    ...overrides,
  }] }, Date.parse(at));
}

test('a new UTC year starts at zero even in an open tab', () => {
  const result = model('2027-01-01T00:00:00Z');
  expect(result.year).toBe(2027);
  expect(result.ytdDeaths).toBe(0);
  expect(model('2027-01-02T00:00:00Z').ytdDeaths).toBe(220);
});

test('year-to-date never backdates to before conflict onset', () => {
  expect(model('2026-06-02', { start_date: '2026-06-01' }).ytdDeaths).toBe(220);
  expect(model('2026-06-02', { start_date: '2026-06-03' }).ytdDeaths).toBe(0);
});

test('references remain distinct from both projections and expire independently', () => {
  const result = model('2026-12-24', {
    reference: { value: 310000, retrieved_at: '2026-12-23T00:00:00Z' },
    civilian_reference: { value: 20000, retrieved_at: '2026-12-24T00:00:00Z' },
  });
  expect(result.totalDeaths).toBe(316740);
  expect(result.totalChildDeaths).toBe(1012);
  expect(result.conflicts[0].reference.value).toBe(310000);
  expect(result.staleCount).toBe(1);
});
