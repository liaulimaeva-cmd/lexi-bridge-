import type { ReactNode } from "react";
import {
  equilibrium, flowRanks, imageCredit, sampleCurve, trendLine, validatedVisual, visualKindName,
  type ChartVisual, type EducationalVisual as Visual, type MarketLine,
} from "@/lib/visual-engine";

/**
 * Draws a validated visual. Every shape is produced here from checked data;
 * nothing the AI wrote is inserted as markup.
 */

const W = 640, H = 330;
const plot = { left: 62, right: 620, top: 22, bottom: 268 };
const short = (value: number) => Number(value.toPrecision(3)).toString();
const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

type Scale = { x: (value: number) => number; y: (value: number) => number; xTicks: number[]; yTicks: number[] };
function ticks(min: number, max: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, index) => min + ((max - min) * index) / count);
}
function scaleFor(xMin: number, xMax: number, yMin: number, yMax: number): Scale {
  const xSpan = xMax - xMin || 1, ySpan = yMax - yMin || 1;
  return {
    x: (value) => plot.left + ((value - xMin) / xSpan) * (plot.right - plot.left),
    y: (value) => plot.bottom - ((value - yMin) / ySpan) * (plot.bottom - plot.top),
    xTicks: ticks(xMin, xMin + xSpan), yTicks: ticks(yMin, yMin + ySpan),
  };
}
function padded(values: number[], includeZero = false): [number, number] {
  let min = Math.min(...values), max = Math.max(...values);
  if (includeZero) { min = Math.min(min, 0); max = Math.max(max, 0); }
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08;
  return [includeZero && min === 0 ? 0 : min - pad, max + pad];
}

function Axes({ scale, xLabel, yLabel, numbersOnX = true }: { scale: Scale; xLabel: string; yLabel: string; numbersOnX?: boolean }) {
  return (
    <g>
      {scale.yTicks.map((tick, index) => (
        <g key={`y${index}`}>
          <line x1={plot.left} x2={plot.right} y1={scale.y(tick)} y2={scale.y(tick)} className="chart-grid" />
          <text x={plot.left - 8} y={scale.y(tick) + 4} textAnchor="end" className="chart-label">{short(tick)}</text>
        </g>
      ))}
      {numbersOnX && scale.xTicks.map((tick, index) => (
        <text key={`x${index}`} x={scale.x(tick)} y={plot.bottom + 18} textAnchor="middle" className="chart-label">{short(tick)}</text>
      ))}
      <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} className="chart-axis" />
      <line x1={plot.left} x2={plot.left} y1={plot.top} y2={plot.bottom} className="chart-axis" />
      {xLabel && <text x={(plot.left + plot.right) / 2} y={H - 8} textAnchor="middle" className="chart-label strong">{xLabel}</text>}
      {yLabel && <text x={16} y={(plot.top + plot.bottom) / 2} textAnchor="middle" transform={`rotate(-90 16 ${(plot.top + plot.bottom) / 2})`} className="chart-label strong">{clip(yLabel, 36)}</text>}
    </g>
  );
}

function Svg({ label, children, height = H }: { label: string; children: ReactNode; height?: number }) {
  return <svg viewBox={`0 0 ${W} ${height}`} className="visual-chart" role="img" aria-label={label}>{children}</svg>;
}

function LabelChart({ data }: { data: ChartVisual }) {
  const count = data.labels.length;
  const description = `${data.title}: ${data.labels.map((label, index) => `${label}: ${data.values[index] ?? ""}`).join(", ")}`;
  if (data.kind === "process") {
    return (
      <ol className="visual-process">
        {data.labels.map((label, index) => (
          <li key={index}><span className="visual-step">{index + 1}</span><span>{label}</span>{index < count - 1 && <span aria-hidden className="process-arrow">↓</span>}</li>
        ))}
      </ol>
    );
  }
  if (data.kind === "table") {
    return (
      <table className="visual-table">
        <thead><tr><th>{data.xLabel || "Category"}</th><th>{data.yLabel || "Value"}</th></tr></thead>
        <tbody>{data.labels.map((label, index) => <tr key={index}><th scope="row">{label}</th><td>{data.values[index]}</td></tr>)}</tbody>
      </table>
    );
  }
  if (data.kind === "pie") {
    const total = data.values.reduce((sum, value) => sum + value, 0);
    let angle = -Math.PI / 2;
    const cx = 170, cy = 150, r = 120;
    return (
      <Svg label={description} height={300}>
        {data.values.map((value, index) => {
          const sweep = (value / total) * Math.PI * 2;
          const start = angle, end = angle + sweep;
          angle = end;
          if (value <= 0) return null;
          const slice = sweep >= Math.PI * 2 - 1e-6
            ? <circle key={index} cx={cx} cy={cy} r={r} className={`chart-slice s${index % 8}`} />
            : <path key={index} className={`chart-slice s${index % 8}`} d={`M${cx} ${cy} L${cx + r * Math.cos(start)} ${cy + r * Math.sin(start)} A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${cx + r * Math.cos(end)} ${cy + r * Math.sin(end)} Z`} />;
          return slice;
        })}
        {data.labels.map((label, index) => (
          <g key={index} transform={`translate(330 ${36 + index * 30})`}>
            <rect width={14} height={14} rx={3} className={`chart-slice s${index % 8}`} />
            <text x={22} y={12} className="chart-label">{clip(label, 26)} — {short(data.values[index] ?? 0)} ({short(((data.values[index] ?? 0) / total) * 100)}%)</text>
          </g>
        ))}
      </Svg>
    );
  }
  const maximum = Math.max(...data.values, 1);
  const scale = scaleFor(0, count, 0, maximum * 1.12);
  const band = (plot.right - plot.left) / count;
  const barWidth = data.kind === "histogram" ? band - 2 : band * 0.6;
  return (
    <>
      <Svg label={description}>
        <Axes scale={scale} xLabel={data.xLabel} yLabel={data.yLabel} numbersOnX={false} />
        {data.kind === "line" && <polyline className="chart-line" points={data.values.map((value, index) => `${plot.left + (index + 0.5) * band},${scale.y(value)}`).join(" ")} />}
        {data.labels.map((label, index) => {
          const value = data.values[index] ?? 0;
          const x = plot.left + (index + 0.5) * band, y = scale.y(value);
          return (
            <g key={index}>
              {data.kind === "line" ? <circle className="chart-point" cx={x} cy={y} r={5} /> : <rect className="chart-bar" x={x - barWidth / 2} y={y} width={barWidth} height={plot.bottom - y} rx={data.kind === "histogram" ? 0 : 3} />}
              <text className="chart-label strong" x={x} y={y - 8} textAnchor="middle">{short(value)}</text>
              <text className="chart-label" x={x} y={plot.bottom + 18} textAnchor="middle">{count > 5 ? index + 1 : clip(label, Math.floor(band / 8))}</text>
            </g>
          );
        })}
      </Svg>
      {count > 5 && <ol className="visual-key">{data.labels.map((label, index) => <li key={index}><b>{index + 1}.</b> {label}</li>)}</ol>}
    </>
  );
}

function FunctionGraph({ data }: { data: Extract<Visual, { kind: "function" }> }) {
  const curves = data.curves.map((curve) => ({ curve, points: sampleCurve(curve, data.xMin, data.xMax) }));
  const ys = [...curves.flatMap((item) => item.points.map((point) => point.y)), ...data.points.map((point) => point.y)];
  const [yMin, yMax] = padded(ys);
  const scale = scaleFor(data.xMin, data.xMax, yMin, yMax);
  return (
    <Svg label={`${data.title}: graph of ${data.curves.map((curve) => curve.label || curve.form).join(", ")} for x from ${data.xMin} to ${data.xMax}`}>
      <Axes scale={scale} xLabel={data.xLabel} yLabel={data.yLabel} />
      {yMin < 0 && yMax > 0 && <line x1={plot.left} x2={plot.right} y1={scale.y(0)} y2={scale.y(0)} className="chart-zero" />}
      {data.xMin < 0 && data.xMax > 0 && <line x1={scale.x(0)} x2={scale.x(0)} y1={plot.top} y2={plot.bottom} className="chart-zero" />}
      {curves.map((item, index) => {
        const last = item.points[item.points.length - 1];
        return (
          <g key={index}>
            <polyline className={`chart-line c${index}`} points={item.points.map((point) => `${scale.x(point.x)},${scale.y(point.y)}`).join(" ")} />
            {item.curve.label && last && <text className={`chart-label strong c${index}`} x={Math.min(scale.x(last.x), plot.right) - 6} y={Math.max(scale.y(last.y) - 8, plot.top + 10)} textAnchor="end">{item.curve.label}</text>}
          </g>
        );
      })}
      {data.points.map((point, index) => (
        <g key={index}><circle className="chart-point" cx={scale.x(point.x)} cy={scale.y(point.y)} r={5} /><text className="chart-label strong" x={scale.x(point.x) + 8} y={scale.y(point.y) - 8}>{point.label}</text></g>
      ))}
    </Svg>
  );
}

function ScatterPlot({ data }: { data: Extract<Visual, { kind: "scatter" }> }) {
  const [xMin, xMax] = padded(data.points.map((point) => point.x));
  const [yMin, yMax] = padded(data.points.map((point) => point.y));
  const scale = scaleFor(xMin, xMax, yMin, yMax);
  const trend = data.trendLine ? trendLine(data.points) : null;
  return (
    <Svg label={`${data.title}: scatter plot of ${data.points.length} points. ${data.points.map((point) => `(${point.x}, ${point.y})`).join(" ")}`}>
      <Axes scale={scale} xLabel={data.xLabel} yLabel={data.yLabel} />
      {trend && <line className="chart-line thin" x1={scale.x(xMin)} y1={scale.y(trend.intercept + trend.slope * xMin)} x2={scale.x(xMax)} y2={scale.y(trend.intercept + trend.slope * xMax)} />}
      {data.points.map((point, index) => <circle key={index} className="chart-point" cx={scale.x(point.x)} cy={scale.y(point.y)} r={4.5} />)}
    </Svg>
  );
}

function SupplyDemand({ data }: { data: Extract<Visual, { kind: "supply_demand" }> }) {
  const lines: { line: MarketLine; label: string; role: "demand" | "supply"; shifted: boolean }[] = [
    { line: data.demand, label: data.demand.label || "D", role: "demand", shifted: false },
    { line: data.supply, label: data.supply.label || "S", role: "supply", shifted: false },
    ...data.shifts.map((shift) => ({
      line: { intercept: shift.intercept, slope: (shift.curve === "demand" ? data.demand : data.supply).slope },
      label: shift.label || (shift.curve === "demand" ? "D₂" : "S₂"), role: shift.curve, shifted: true,
    })),
  ];
  const demands = lines.filter((item) => item.role === "demand"), supplies = lines.filter((item) => item.role === "supply");
  const crossings = demands.flatMap((demand) => supplies.flatMap((supply) => {
    const point = equilibrium(demand.line, supply.line);
    return point ? [{ ...point, original: !demand.shifted && !supply.shifted }] : [];
  }));
  const qMax = Math.max(...crossings.map((point) => point.quantity)) * 1.9;
  const pMax = Math.max(...crossings.map((point) => point.price)) * 1.9;
  const scale = scaleFor(0, qMax, 0, pMax);
  // Draw each line only where price and quantity stay inside the chart.
  const segment = (line: MarketLine) => {
    const candidates = [0, qMax, -line.intercept / line.slope, (pMax - line.intercept) / line.slope]
      .filter((q) => q >= 0 && q <= qMax)
      .map((q) => ({ q, p: line.intercept + line.slope * q }))
      .filter((point) => point.p >= -1e-9 && point.p <= pMax + 1e-9)
      .sort((a, b) => a.q - b.q);
    const first = candidates[0], last = candidates[candidates.length - 1];
    return first && last ? { first, last } : null;
  };
  const visible = data.showEquilibrium ? crossings : [];
  return (
    <Svg label={`${data.title}: supply and demand diagram. Demand: price = ${data.demand.intercept} ${data.demand.slope} × quantity. Supply: price = ${data.supply.intercept} + ${data.supply.slope} × quantity.`}>
      <Axes scale={scale} xLabel={data.xLabel} yLabel={data.yLabel} />
      {lines.map((item, index) => {
        const part = segment(item.line);
        if (!part) return null;
        return (
          <g key={index}>
            <line className={`chart-line market-${item.role} ${item.shifted ? "shifted" : ""}`} x1={scale.x(part.first.q)} y1={scale.y(part.first.p)} x2={scale.x(part.last.q)} y2={scale.y(part.last.p)} />
            {item.role === "demand"
              ? <text className="chart-label strong market-demand" x={scale.x(part.first.q) + 10} y={scale.y(part.first.p) + 4}>{item.label}</text>
              : <text className="chart-label strong market-supply" x={scale.x(part.last.q) - 6} y={scale.y(part.last.p) - 10} textAnchor="end">{item.label}</text>}
          </g>
        );
      })}
      {visible.map((point, index) => (
        <g key={index}>
          <line className="chart-guide" x1={plot.left} x2={scale.x(point.quantity)} y1={scale.y(point.price)} y2={scale.y(point.price)} />
          <line className="chart-guide" x1={scale.x(point.quantity)} x2={scale.x(point.quantity)} y1={scale.y(point.price)} y2={plot.bottom} />
          <circle className="chart-point" cx={scale.x(point.quantity)} cy={scale.y(point.price)} r={5} />
          <text className="chart-label strong" x={scale.x(point.quantity) + 9} y={scale.y(point.price) + 4}>{point.original ? "E" : "E₂"} ({short(point.quantity)}, {short(point.price)})</text>
        </g>
      ))}
    </Svg>
  );
}

function Flowchart({ data }: { data: Extract<Visual, { kind: "flowchart" }> }) {
  const ranks = flowRanks(data.nodes, data.edges);
  const rows = new Map<number, string[]>();
  for (const node of data.nodes) rows.set(ranks.get(node.id) ?? 0, [...(rows.get(ranks.get(node.id) ?? 0) ?? []), node.id]);
  const widest = Math.max(...[...rows.values()].map((row) => row.length));
  const boxW = Math.min(170, (W - 40) / widest - 16), boxH = 50, gapY = 46;
  const depth = Math.max(...rows.keys()) + 1;
  const height = depth * boxH + (depth - 1) * gapY + 30;
  const position = new Map<string, { x: number; y: number }>();
  for (const [rank, ids] of rows) ids.forEach((id, index) => position.set(id, { x: (W / (ids.length + 1)) * (index + 1), y: 15 + boxH / 2 + rank * (boxH + gapY) }));
  const perLine = Math.max(8, Math.floor(boxW / 7.5));
  return (
    <Svg height={height} label={`${data.title}: flowchart. ${data.edges.map((edge) => `${data.nodes.find((node) => node.id === edge.from)?.label} → ${data.nodes.find((node) => node.id === edge.to)?.label}${edge.label ? ` (${edge.label})` : ""}`).join("; ")}`}>
      <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" className="flow-head" /></marker></defs>
      {data.edges.map((edge, index) => {
        const from = position.get(edge.from), to = position.get(edge.to);
        if (!from || !to) return null;
        const down = to.y > from.y;
        const same = to.y === from.y;
        const path = same
          ? `M${from.x + (to.x > from.x ? boxW / 2 : -boxW / 2)} ${from.y} L${to.x + (to.x > from.x ? -boxW / 2 : boxW / 2)} ${to.y}`
          : down
            ? `M${from.x} ${from.y + boxH / 2} C${from.x} ${from.y + boxH / 2 + gapY / 2} ${to.x} ${to.y - boxH / 2 - gapY / 2} ${to.x} ${to.y - boxH / 2}`
            : `M${from.x + boxW / 2} ${from.y} C${Math.min(W - 6, Math.max(from.x, to.x) + boxW / 2 + 46)} ${from.y} ${Math.min(W - 6, Math.max(from.x, to.x) + boxW / 2 + 46)} ${to.y} ${to.x + boxW / 2} ${to.y}`;
        return (
          <g key={index}>
            <path d={path} className="flow-edge" markerEnd="url(#flow-arrow)" />
            {edge.label && <text className="chart-label strong flow-label" textAnchor="middle" x={same ? (from.x + to.x) / 2 : down ? (from.x + to.x) / 2 + 6 : Math.min(W - 30, Math.max(from.x, to.x) + boxW / 2 + 30)} y={same ? from.y - 6 : (from.y + to.y) / 2 + 4}>{clip(edge.label, 14)}</text>}
          </g>
        );
      })}
      {data.nodes.map((node) => {
        const at = position.get(node.id);
        if (!at) return null;
        const words = clip(node.label, perLine * 2);
        const lines = words.length > perLine ? [words.slice(0, words.lastIndexOf(" ", perLine) > 0 ? words.lastIndexOf(" ", perLine) : perLine), words.slice(words.lastIndexOf(" ", perLine) > 0 ? words.lastIndexOf(" ", perLine) + 1 : perLine)] : [words];
        return (
          <g key={node.id} transform={`translate(${at.x} ${at.y})`} className={`flow-node ${node.shape}`}>
            {node.shape === "decision"
              ? <polygon points={`0,${-boxH / 2 - 6} ${boxW / 2 + 6},0 0,${boxH / 2 + 6} ${-boxW / 2 - 6},0`} />
              : <rect x={-boxW / 2} y={-boxH / 2} width={boxW} height={boxH} rx={node.shape === "step" ? 6 : boxH / 2} />}
            <text textAnchor="middle" className="chart-label" y={lines.length === 1 ? 5 : -3}>{lines.map((line, index) => <tspan key={index} x={0} dy={index === 0 ? 0 : 15}>{line}</tspan>)}</text>
          </g>
        );
      })}
    </Svg>
  );
}

type TreeNode = { id: string; label: string; children: TreeNode[] };
function Hierarchy({ data }: { data: Extract<Visual, { kind: "hierarchy" }> }) {
  const items = new Map<string, TreeNode>(data.nodes.map((node) => [node.id, { id: node.id, label: node.label, children: [] }]));
  let root: TreeNode | undefined;
  for (const node of data.nodes) {
    const item = items.get(node.id);
    if (!item) continue;
    if (!node.parent) root = item; else items.get(node.parent)?.children.push(item);
  }
  if (!root) return null;
  return <div className="visual-tree" role="group" aria-label={data.title}><TreeItem item={root} /></div>;
}
function TreeItem({ item }: { item: TreeNode }) {
  return (
    <div className="tree-item">
      <span className="tree-box">{item.label}</span>
      {item.children.length > 0 && <div className="tree-children">{item.children.map((child) => <TreeItem key={child.id} item={child} />)}</div>}
    </div>
  );
}

function Cycle({ data }: { data: Extract<Visual, { kind: "cycle" }> }) {
  const count = data.stages.length, cx = W / 2, cy = 175, rx = 215, ry = 125;
  const at = (index: number) => { const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count; return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) }; };
  return (
    <Svg height={350} label={`${data.title}: cycle. ${data.stages.join(" → ")} → back to ${data.stages[0]}`}>
      <defs><marker id="cycle-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 z" className="flow-head" /></marker></defs>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} className="flow-edge" />
      {data.stages.map((_, index) => {
        const angle = -Math.PI / 2 + ((index + 0.5) * 2 * Math.PI) / count;
        const x = cx + rx * Math.cos(angle), y = cy + ry * Math.sin(angle);
        const tx = -rx * Math.sin(angle), ty = ry * Math.cos(angle);
        const length = Math.hypot(tx, ty) || 1;
        return <line key={index} x1={x - (tx / length) * 6} y1={y - (ty / length) * 6} x2={x} y2={y} className="flow-edge" markerEnd="url(#cycle-arrow)" />;
      })}
      {data.centerLabel && <text x={cx} y={cy + 5} textAnchor="middle" className="chart-label strong">{clip(data.centerLabel, 30)}</text>}
      {data.stages.map((stage, index) => {
        const point = at(index);
        return (
          <g key={index} transform={`translate(${point.x} ${point.y})`} className="flow-node step">
            <rect x={-74} y={-20} width={148} height={40} rx={6} />
            <text textAnchor="middle" y={5} className="chart-label">{clip(stage, 20)}</text>
          </g>
        );
      })}
    </Svg>
  );
}

function Venn({ data }: { data: Extract<Visual, { kind: "venn" }> }) {
  const list = (items: string[], x: number) => items.map((item, index) => <text key={index} x={x} y={130 + index * 22 - (items.length - 1) * 11 + 30} textAnchor="middle" className="chart-label">{clip(item, 20)}</text>);
  return (
    <Svg height={320} label={`${data.title}: comparison. Only ${data.left.label}: ${data.left.items.join(", ") || "none"}. Both: ${data.both.join(", ") || "none"}. Only ${data.right.label}: ${data.right.items.join(", ") || "none"}.`}>
      <ellipse cx={235} cy={170} rx={205} ry={135} className="venn-set left" />
      <ellipse cx={405} cy={170} rx={205} ry={135} className="venn-set right" />
      <text x={140} y={28} textAnchor="middle" className="chart-label strong">{clip(data.left.label, 28)}</text>
      <text x={500} y={28} textAnchor="middle" className="chart-label strong">{clip(data.right.label, 28)}</text>
      <text x={320} y={62} textAnchor="middle" className="chart-label strong">Both</text>
      {list(data.left.items, 125)}{list(data.both, 320)}{list(data.right.items, 515)}
    </Svg>
  );
}

function Body({ data }: { data: Visual }) {
  switch (data.kind) {
    case "function": return <FunctionGraph data={data} />;
    case "scatter": return <ScatterPlot data={data} />;
    case "supply_demand": return <SupplyDemand data={data} />;
    case "flowchart": return <Flowchart data={data} />;
    case "hierarchy": return <Hierarchy data={data} />;
    case "cycle": return <Cycle data={data} />;
    case "venn": return <Venn data={data} />;
    case "comparison":
      return (
        <table className="visual-table">
          <thead><tr><th>{data.rowHeader}</th>{data.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
          <tbody>{data.rows.map((row, index) => <tr key={index}><th scope="row">{row.label}</th>{row.cells.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
        </table>
      );
    case "layers":
      return <ol className="visual-layers">{data.layers.map((layer, index) => <li key={index}><strong>{layer.label}</strong>{layer.detail && <span className="small">{layer.detail}</span>}</li>)}</ol>;
    case "image":
      return (
        <>
          <img className="visual-photo" src={data.url} alt={data.alt} loading="lazy" referrerPolicy="no-referrer" />
          <p className="visual-credit small">
            Photo: <a href={data.pageUrl} target="_blank" rel="noopener noreferrer">{imageCredit(data)}</a>
            {data.licenseUrl.startsWith("https://") && <> · <a href={data.licenseUrl} target="_blank" rel="noopener noreferrer">licence</a></>}
          </p>
        </>
      );
    default: return <LabelChart data={data} />;
  }
}

export function EducationalVisual({ visual }: { visual?: unknown }) {
  const data = validatedVisual(visual);
  if (!data) return null;
  return (
    <figure className="educational-visual" data-visual-kind={data.kind}>
      <figcaption><span className="visual-title">{data.title}</span><span className="visual-kind">{visualKindName(data)}</span></figcaption>
      <Body data={data} />
      {data.caption && <p className="small mt-3">{data.caption}</p>}
    </figure>
  );
}
