import { formatDate } from '../../utils/format';

const CHART = { left: 42, right: 710, top: 18, bottom: 184 };
const HEIGHT = CHART.bottom - CHART.top;

export default function TaskAnalyticsChart({ days = [] }) {
  const max = Math.max(4, ...days.map((day) => day.count));
  const step = (CHART.right - CHART.left) / Math.max(days.length, 1);
  const barWidth = Math.min(42, step * 0.46);
  const ticks = [0, Math.ceil(max / 3), Math.ceil((max * 2) / 3), max];

  if (!days.length || days.every((day) => day.count === 0)) {
    return <div className="analytics-empty"><span className="analytics-empty-mark">0</span><b>No completed tasks this week</b><span>Completed task activity will appear here as work moves to Done.</span></div>;
  }

  return (
    <div className="analytics-chart-wrap">
      <svg className="analytics-chart" viewBox="0 0 740 230" role="img" aria-label={`Tasks completed over the last seven days. ${days.map((day) => `${formatDate(day.date)}: ${day.count}`).join('; ')}.`}>
        {ticks.map((tick) => {
          const y = CHART.bottom - (tick / max) * HEIGHT;
          return <g key={tick}><line x1={CHART.left} x2={CHART.right} y1={y} y2={y} className="analytics-gridline" /><text x="30" y={y + 4} textAnchor="end" className="analytics-axis-label">{tick}</text></g>;
        })}
        {days.map((day, index) => {
          const x = CHART.left + step * index + (step - barWidth) / 2;
          const height = day.count ? Math.max(4, (day.count / max) * HEIGHT) : 2;
          const y = CHART.bottom - height;
          const label = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
          return <g key={day.date} className="analytics-bar-group"><rect x={x} y={CHART.top} width={barWidth} height={HEIGHT} rx="9" className="analytics-bar-track" /><rect x={x} y={y} width={barWidth} height={height} rx="8" className="analytics-bar" tabIndex="0" aria-label={`${formatDate(day.date)}: ${day.count} completed`}><title>{formatDate(day.date)} · {day.count} completed</title></rect><text x={x + barWidth / 2} y="211" textAnchor="middle" className="analytics-axis-label">{label}</text></g>;
        })}
      </svg>
      <p className="sr-only">Daily completed task counts for the last seven days.</p>
    </div>
  );
}
