'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowRight, BarChart3, CheckCheck, ClipboardList, Clock3, Files, MapPin } from 'lucide-react';
import { categories } from '@/lib/directory';
import { usePilot, usePilotLabels } from './pilot-context';
import type { Count, Summary } from '@/lib/contracts';
import { api, ErrorMessage } from './shared';

const chartDate = (date: string) => new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date));
const formatCount = (value: Count) => value === null ? '—' : value.toLocaleString('en-IN');

export function Dashboard({ initial, selected, hotspots }: { initial: Summary; hotspots: { area: string; category: string; incidents: number }[]; selected: { area?: string; category?: string; days: string } }) {
  const { areas } = usePilot();
  const { areaLabel } = usePilotLabels();
  const [summary, setSummary] = useState(initial);
  const [period, setPeriod] = useState(selected.days);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = new URLSearchParams();
    for (const [name, value] of form) if (value) params.set(name, String(value));
    setLoading(true);
    setError('');
    try {
      setSummary(await api<Summary>(`/public/summary?${params}`));
      setPeriod(params.get('days') ?? '30');
    } catch (error) { setError((error as Error).message); }
    finally { setLoading(false); }
  }

  const metrics = [
    { label: 'Reports submitted', value: summary.reports, description: 'All citizen submissions', icon: ClipboardList, color: 'green' },
    { label: 'Unique incidents', value: summary.incidents, description: 'After linking duplicate reports', icon: Files, color: 'blue' },
    { label: 'In progress', value: summary.inProgress, description: 'Being handled by authorities', icon: Clock3, color: 'gold' },
    { label: 'Resolved', value: summary.resolved, description: 'Action recorded by authorities', icon: CheckCheck, color: 'mint' },
  ];
  const maxCategory = Math.max(1, ...summary.categories.map(({ count }) => count));

  return <>
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-inner">
        <p className="hero-kicker"><span /> COMMUNITY REPORTING</p>
        <h1 id="hero-title">Better streets<br />start with us.</h1>
        <p>Report a local issue, follow its progress, and see how your community is getting things done.</p>
        <div className="hero-actions">
          <Link className="button hero-primary" href="/report">Report an issue <ArrowRight size={17} /></Link>
          <Link className="button hero-secondary" href="/track">Track a case</Link>
        </div>
      </div>
    </section>

    <section className="dashboard" aria-labelledby="dashboard-title">
      <header className="section-heading">
        <div><p className="eyebrow"><BarChart3 size={15} /> PUBLIC INSIGHTS</p><h2 id="dashboard-title">Community overview</h2>
          <p>See what residents are reporting and how cases are progressing.</p></div>
        <span className="data-tag"><span /> Demo data</span>
      </header>
      <search className="filter-bar">
        <form action="/" method="get" onSubmit={apply} aria-label="Dashboard filters">
          <div className="filter-area"><MapPin size={16} /><select name="area" aria-label="Area" defaultValue={selected.area ?? ''}><option value="">All pilot areas</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.label}</option>)}</select></div>
          <select name="category" aria-label="Category" defaultValue={selected.category ?? ''}><option value="">All categories</option>{categories.filter(({ id }) => id !== 'police').map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select>
          <select name="days" aria-label="Date range" defaultValue={selected.days}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
          <button className="button button-small outline" disabled={loading} type="submit">{loading ? 'Applying…' : 'Apply filters'}</button>
        </form>
      </search>
      <ErrorMessage message={error} />
      <div aria-busy={loading} aria-live="polite" className="metrics">
        {metrics.map(({ label, value, description, icon: Icon, color }) => <article className="metric" key={label}>
          <span className={`metric-icon ${color}`}><Icon size={19} strokeWidth={1.8} /></span>
          <p className="metric-label">{label}</p>
          <p className="metric-value">{formatCount(value)}</p>
          <p className="metric-description">{description}</p>
        </article>)}
      </div>

      <div className="analytics">
        <section className="panel chart-panel">
          <div className="panel-heading"><h3>Reporting activity</h3><p>Reports received and incidents first resolved</p></div>
          <div className="chart-legend"><span><i /> Reports</span><span><i /> Resolutions</span></div>
          <div className="chart" role="img" aria-label={`Reports and resolutions over the last ${period} days. A table follows the chart.`}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart data={summary.trend} margin={{ top: 10, right: 8, left: -19, bottom: 0 }} accessibilityLayer={false}>
                <defs>
                  <linearGradient id="reportsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="4%" stopColor="#80a98a" stopOpacity={0.35} /><stop offset="98%" stopColor="#80a98a" stopOpacity={0.04} /></linearGradient>
                </defs>
                <CartesianGrid stroke="#e8ece5" vertical={false} strokeDasharray="4 4" />
                <XAxis dataKey="date" tickFormatter={chartDate} tickLine={false} axisLine={false} tickMargin={10} tick={{ fill: '#617065', fontSize: 11 }} minTickGap={15} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: '#617065', fontSize: 11 }} />
                <Tooltip labelFormatter={(date) => chartDate(String(date))} />
                <Area name="Reports" type="monotone" dataKey="reported" stroke="#377355" strokeWidth={2.5} fill="url(#reportsFill)" isAnimationActive={false} />
                <Area name="Resolutions" type="monotone" dataKey="resolved" stroke="#ad762f" strokeWidth={2} fill="transparent" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <details className="chart-table">
            <summary>View activity data</summary>
            <table><thead><tr><th scope="col">Period start</th><th scope="col">Reports</th><th scope="col">Resolutions</th></tr></thead>
              <tbody>{summary.trend.map((point) => <tr key={point.date}><th scope="row">{chartDate(point.date)}</th><td>{formatCount(point.reported)}</td><td>{formatCount(point.resolved)}</td></tr>)}</tbody></table>
          </details>
        </section>
        <section className="panel category-panel">
          <div className="panel-heading"><h3>Top issue categories</h3><p>Unique incidents by issue type</p></div>
          {summary.categories.length ? <ol className="category-list">{summary.categories.slice(0, 5).map((category) => <li key={category.id}>
            <div><span>{category.label}</span><strong>{category.count}</strong></div>
            <span className="progress-track" aria-hidden="true"><i style={{ width: `${category.count / maxCategory * 100}%`, background: category.color }} /></span>
          </li>)}</ol> : <p className="empty-hint">No category counts to display for these filters.</p>}
        </section>
      </div>
      <div className="analytics secondary-analytics">
        <section className="panel">
          <div className="panel-heading"><h3>Where cases stand</h3><p>Latest status for incidents reported in the selected period</p></div>
          <dl className="breakdown">{summary.statuses.map(({ label, count }) => <div key={label}><dt>{label}</dt><dd>{formatCount(count)}</dd></div>)}</dl>
        </section>
        <section className="panel">
          <div className="panel-heading"><h3>Response times</h3><p>Median time from initial submission</p></div>
          <dl className="breakdown">
            <div><dt>Authority acknowledgment <small>{formatCount(summary.acknowledgmentCount)} measured</small></dt><dd>{formatCount(summary.medianAcknowledgmentHours)}{summary.medianAcknowledgmentHours !== null && ' h'}</dd></div>
            <div><dt>First resolution <small>{formatCount(summary.resolutionCount)} measured</small></dt><dd>{formatCount(summary.medianResolutionHours)}{summary.medianResolutionHours !== null && ' h'}</dd></div>
          </dl>
        </section>
      </div>
      {!!hotspots.length && <section className="panel secondary-analytics">
        <div className="panel-heading"><h3>Recurring service issues</h3><p>Area and category groups with at least five distinct incidents over the last 30 days.</p></div>
        <dl className="breakdown">{hotspots.map((entry) => <div key={entry.area+'/'+entry.category}>
          <dt>{areaLabel(entry.area)}<small>{categories.find(({id}) => id===entry.category)?.label}</small></dt>
          <dd>{entry.incidents}</dd>
        </div>)}</dl>
      </section>}
      <p className="data-note"><ArrowDownRight size={15} /> Demo coverage includes {areas.length} configured areas. Small counts and sensitive categories are withheld.</p>
      {summary.updatedAt && <p className="data-note">Last refreshed {chartDate(summary.updatedAt)} · {summary.updatedAt.slice(11, 16)} UTC</p>}
    </section>
  </>;
}
