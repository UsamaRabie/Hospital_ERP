'use client';

import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';

export interface RevenueExpenseDatum {
  name: string;
  'إيرادات': number;
  'مصروفات': number;
}

export default function RevenueExpenseChart({ data }: { data: RevenueExpenseDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Legend />
        <Bar dataKey="إيرادات" fill="#18A66A" radius={[4, 4, 0, 0]} />
        <Bar dataKey="مصروفات" fill="#D94B4B" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
