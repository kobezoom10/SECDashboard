import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTip } from "./ui.jsx";

const axis = { fill: "#9aa5b5", fontSize: 12 };

// Multi-series line chart over years. series: [{key, name, color}]
export default function YearChart({ data, series, height = 260, fmt, unit = "Year" }) {
  return (
    <div className="chartbox">
      <div role="img" aria-label="Line chart by year. A table of the same numbers follows.">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#202833" vertical={false} />
          <XAxis dataKey="year" tick={axis} axisLine={{ stroke: "#2a3340" }} tickLine={false} minTickGap={24} />
          <YAxis tick={axis} axisLine={false} tickLine={false} tickFormatter={fmt} width={56} />
          <Tooltip content={<ChartTip fmt={fmt} />} cursor={{ stroke: "#6f7a8a", strokeDasharray: "3 3" }} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 13, color: "#9aa5b5", paddingTop: 8 }} />
          {series.map((s) => (
            <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={data.length < 3} activeDot={{ r: 4, stroke: "#171c24", strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
      </div>
      <details className="tableview">
        <summary>View as table</summary>
        <div className="scroll">
          <table className="table">
            <thead>
              <tr><th>{unit}</th>{series.map((s) => <th key={s.key}>{s.name}</th>)}</tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.year}><td>{d.year}</td>{series.map((s) => <td key={s.key}>{fmt ? fmt(d[s.key]) : d[s.key]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
