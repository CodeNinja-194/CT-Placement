import { Card, Empty, Segmented, Table } from 'antd';
import { useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line, LabelList, Legend } from 'recharts';

// Validated categorical palette (fixed order, never cycled)
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const AXIS = { stroke: '#8c8b86', fontSize: 12 };
const GRID = '#ecebe7';

const tooltipStyle = { contentStyle: { borderRadius: 8, border: '1px solid #e7e6e1', fontSize: 12 }, cursor: { fill: 'rgba(0,0,0,0.04)' } };

// Every chart can flip to a table view (accessibility + exact numbers)
function ChartCard({ title, data, height = 260, children, columns, extra }) {
  const [view, setView] = useState('Chart');
  const empty = !data?.length || data.every((d) => Object.values(d).every((v) => typeof v !== 'number' || v === 0));
  return (
    <Card size="small" title={title} extra={<>{extra}{!empty && columns && <Segmented size="small" options={['Chart', 'Table']} value={view} onChange={setView} />}</>} className="chart-card">
      {empty ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No data yet" style={{ height: height - 40, display: 'grid', placeContent: 'center' }} />
        : view === 'Table' ? <Table size="small" pagination={false} scroll={{ y: height - 40 }} rowKey={(r, i) => i} dataSource={data} columns={columns.map(([k, t]) => ({ title: t, dataIndex: k }))} />
          : <div style={{ height }}><ResponsiveContainer>{children}</ResponsiveContainer></div>}
    </Card>
  );
}

export function BarCard({ title, data, x, y, name, horizontal, color = SERIES[0], height, suffix = '', labels = true }) {
  const columns = [[x, title.split(' ')[0]], [y, name || y]];
  if (horizontal) {
    return (
      <ChartCard title={title} data={data} height={height || Math.max(180, (data?.length || 1) * 34 + 40)} columns={columns}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
          <YAxis type="category" dataKey={x} tick={AXIS} width={110} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipStyle} formatter={(v) => [`${v}${suffix}`, name || y]} />
          <Bar dataKey={y} fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}>
            {labels && <LabelList dataKey={y} position="right" style={{ fontSize: 11, fill: '#52514e' }} formatter={(v) => `${v}${suffix}`} />}
          </Bar>
        </BarChart>
      </ChartCard>
    );
  }
  return (
    <ChartCard title={title} data={data} height={height} columns={columns}>
      <BarChart data={data} margin={{ left: -12, right: 8, top: 16, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} axisLine={false} tickLine={false} interval={0} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle} formatter={(v) => [`${v}${suffix}`, name || y]} />
        <Bar dataKey={y} fill={color} radius={[4, 4, 0, 0]} maxBarSize={44}>
          {labels && data?.length <= 12 && <LabelList dataKey={y} position="top" style={{ fontSize: 11, fill: '#52514e' }} formatter={(v) => (v ? `${v}${suffix}` : '')} />}
        </Bar>
      </BarChart>
    </ChartCard>
  );
}

export function GroupedBarCard({ title, data, x, series, height }) {
  return (
    <ChartCard title={title} data={data} height={height} columns={[[x, x], ...series.map((s) => [s.key, s.name])]}>
      <BarChart data={data} margin={{ left: -12, right: 8, top: 8, bottom: 4 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
      </BarChart>
    </ChartCard>
  );
}

export function LineCard({ title, data, x, y, name, height, suffix = '' }) {
  return (
    <ChartCard title={title} data={data} height={height} columns={[[x, x], [y, name || y]]}>
      <LineChart data={data} margin={{ left: -12, right: 16, top: 12, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey={x} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip {...tooltipStyle} cursor={{ stroke: '#bbb', strokeDasharray: '3 3' }} formatter={(v) => [`${v}${suffix}`, name || y]} />
        <Line type="monotone" dataKey={y} stroke={SERIES[0]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 5 }} />
      </LineChart>
    </ChartCard>
  );
}

// Funnel: stage bars sized to their count, with % carried on from the first stage
export function FunnelCard({ title, data }) {
  const first = data?.[0]?.count || 0;
  return (
    <Card size="small" title={title} className="chart-card">
      {!first ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No data yet" /> : (
        <div className="funnel">
          {data.map((d, i) => {
            const w = Math.max(2, (d.count / first) * 100);
            const prev = i ? data[i - 1].count : null;
            return (
              <div key={d.stage} className="funnel-row" title={`${d.stage}: ${d.count}`}>
                <div className="funnel-label">{d.stage}</div>
                <div className="funnel-track">
                  <div className="funnel-bar" style={{ width: `${w * 0.7}%`, background: SERIES[0] }} />
                  <span className="funnel-value">{d.count}{prev ? <span className="funnel-drop"> · {Math.round((d.count / prev) * 100)}% of previous</span> : null}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
