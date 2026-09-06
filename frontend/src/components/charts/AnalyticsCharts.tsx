'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line,
} from 'recharts';

const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

interface AnalyticsChartsProps {
  statusData: { name: string; value: number }[];
  specialtyData: { name: string; value: number }[];
  userGrowthData: Record<string, any>[];
}

export default function AnalyticsCharts({ statusData, specialtyData, userGrowthData }: AnalyticsChartsProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card><CardHeader><CardTitle>حالة المواعيد</CardTitle></CardHeader><CardContent><div className="h-80">
        <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>{statusData.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
      </div></CardContent></Card>
      <Card><CardHeader><CardTitle>التخصصات الطبية</CardTitle></CardHeader><CardContent><div className="h-80">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={specialtyData} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" /><YAxis type="category" dataKey="name" width={100} /><Tooltip /><Bar dataKey="value" fill="#3b82f6" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>
      </div></CardContent></Card>
      <Card><CardHeader><CardTitle>نمو المستخدمين</CardTitle></CardHeader><CardContent><div className="h-80">
        <ResponsiveContainer width="100%" height="100%"><LineChart data={userGrowthData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Line type="monotone" dataKey="مستخدمين" stroke="#22c55e" strokeWidth={2} /></LineChart></ResponsiveContainer>
      </div></CardContent></Card>
      <Card><CardHeader><CardTitle>التخصصات (عدد الأطباء)</CardTitle></CardHeader><CardContent><div className="h-80">
        <ResponsiveContainer width="100%" height="100%"><BarChart data={specialtyData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" angle={-45} textAnchor="end" height={80} /><YAxis /><Tooltip /><Bar dataKey="value" fill="#a855f7" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
      </div></CardContent></Card>
    </div>
  );
}
