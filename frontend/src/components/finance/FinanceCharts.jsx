import React from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler
);

const palette = ['#10b981', '#0ea5e9', '#f59e0b', '#f43f5e', '#8b5cf6', '#64748b'];

const monthLabel = (value) => {
  const [year, month] = String(value).split('-');
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('en-IN', {
    month: 'short',
  });
};

export const TrendLine = ({ series = [], label = 'Value', color = '#10b981' }) => {
  const data = {
    labels: series.map((row) => monthLabel(row.month)),
    datasets: [
      {
        label,
        data: series.map((row) => Number(row.value || 0) / 100),
        borderColor: color,
        backgroundColor: `${color}22`,
        fill: true,
        tension: 0.35,
        pointRadius: 2,
      },
    ],
  };
  return (
    <Line
      data={data}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { color: '#64748b' } },
          x: { grid: { display: false }, ticks: { color: '#64748b' } },
        },
      }}
    />
  );
};

export const ComparisonBars = ({ series = [], label = 'Value', color = '#0ea5e9' }) => {
  const data = {
    labels: series.map((row) => monthLabel(row.month)),
    datasets: [
      {
        label,
        data: series.map((row) => Number(row.value || 0) / 100),
        backgroundColor: color,
        borderRadius: 6,
      },
    ],
  };
  return (
    <Bar
      data={data}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { color: '#64748b' } },
          x: { grid: { display: false }, ticks: { color: '#64748b' } },
        },
      }}
    />
  );
};

export const StatusDoughnut = ({ rows = [] }) => {
  const data = {
    labels: rows.map((row) => row.label || row.status),
    datasets: [
      {
        data: rows.map((row) => Number(row.count || 0)),
        backgroundColor: palette,
        borderWidth: 0,
      },
    ],
  };
  return (
    <Doughnut
      data={data}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, color: '#64748b' } } },
      }}
    />
  );
};
