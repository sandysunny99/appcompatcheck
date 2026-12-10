interface Props {
  values: (number | null)[];
  max?: number;
  label: string;
  tone?: 'teal' | 'blue' | 'orange';
}

/** Line of real samples; gaps (null) break the line instead of being drawn as zero. */
export function Sparkline({ values, max, label, tone = 'teal' }: Props) {
  const width = 320;
  const height = 64;
  const numeric = values.filter((v): v is number => v !== null);
  if (numeric.length < 2) {
    return (
      <svg className="spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: waiting for samples`}>
        <text x="8" y="36" className="spark-empty">
          waiting for samples
        </text>
      </svg>
    );
  }
  const top = max ?? Math.max(...numeric, 1);
  const step = width / Math.max(values.length - 1, 1);
  const segments: string[] = [];
  let current = '';
  values.forEach((v, i) => {
    if (v === null) {
      if (current) segments.push(current);
      current = '';
      return;
    }
    const x = (i * step).toFixed(1);
    const y = (height - (Math.min(v, top) / top) * (height - 4) - 2).toFixed(1);
    current += `${current ? 'L' : 'M'}${x},${y}`;
  });
  if (current) segments.push(current);
  return (
    <svg className={`spark spark-${tone}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {segments.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
