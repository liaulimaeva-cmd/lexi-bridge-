import { validatedVisual } from "@/lib/learning-tools";

export function EducationalVisual({ visual }: { visual?: unknown }) {
  const data = validatedVisual(visual);
  if (!data) return null;
  const maximum = Math.max(...data.values, 1);
  const chartWidth = 560;
  const count = data.labels.length;
  return (
    <figure className="educational-visual">
      <figcaption className="font-semibold mb-3">{data.title}</figcaption>
      {data.kind === "process" ? (
        <ol className="visual-process">
          {data.labels.map((label, i) => <li key={i}><span className="small">{i + 1}</span><span>{label}</span>{i < count - 1 && <span aria-hidden className="process-arrow">↓</span>}</li>)}
        </ol>
      ) : data.kind === "table" ? (
        <table className="visual-table"><thead><tr><th>{data.xLabel || "Category"}</th><th>{data.yLabel || "Value"}</th></tr></thead><tbody>{data.labels.map((label, i) => <tr key={i}><th scope="row">{label}</th><td>{data.values[i]}</td></tr>)}</tbody></table>
      ) : (
        <>
          <span className="small">{data.yLabel}</span>
          <svg viewBox="0 0 640 310" className="visual-chart" role="img" aria-label={`${data.title}: ${data.labels.map((l, i) => `${l}: ${data.values[i]}`).join(", ")}`}>
            {[0, 1, 2, 3, 4].map((n) => <g key={n}><line x1="60" y1={250 - n * 50} x2="620" y2={250 - n * 50} className="chart-grid" /><text x="52" y={254 - n * 50} textAnchor="end" className="chart-label">{Number((maximum * n / 4).toPrecision(3))}</text></g>)}
            {data.kind === "line" && <polyline className="chart-line" points={data.values.map((v, i) => `${60 + (i + .5) * chartWidth / count},${250 - v / maximum * 200}`).join(" ")} />}
            {data.labels.map((label, i) => {
              const value = data.values[i] ?? 0;
              const x = 60 + (i + .5) * chartWidth / count;
              const y = 250 - value / maximum * 200;
              return <g key={i}>{data.kind === "bar" ? <rect className="chart-bar" x={x - chartWidth / count * .3} y={y} width={chartWidth / count * .6} height={250 - y} rx="3" /> : <circle className="chart-point" cx={x} cy={y} r="5" />}<text className="chart-label" x={x} y={y - 10} textAnchor="middle">{value}</text><text className="chart-label" x={x} y="272" textAnchor="middle">{i + 1}</text></g>;
            })}
            <text x="340" y="303" textAnchor="middle" className="chart-label">{data.xLabel}</text>
          </svg>
          <ol className="visual-key">{data.labels.map((label, i) => <li key={i}><b>{i + 1}.</b> {label}</li>)}</ol>
        </>
      )}
      {data.caption && <p className="small mt-3">{data.caption}</p>}
    </figure>
  );
}