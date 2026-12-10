/* One place that turns an analytics payload into what the screens render.
 *
 * The analytics endpoints answer { success, data: { period, ... } }, and each
 * metric lives one level down from where the screens first looked: the clinical
 * and patient numbers sit under `kpis`, expenses under `expensesByCategory`, and
 * the claim counts are a single object rather than a status array. Mapping it
 * here keeps nine components from each guessing at the shape, and keeps every
 * read safe when a section is missing: an absent array becomes [] and an absent
 * number becomes 0, so a screen renders its zero state instead of crashing.
 */

type Any = Record<string, any>;

/** The payload object from an axios response, or {} when the call failed. */
export function analyticsBody(res: { data?: unknown } | undefined): Any {
  const body = (res?.data ?? {}) as Any;
  if (body && typeof body === 'object' && body.data && typeof body.data === 'object') return body.data as Any;
  return body && typeof body === 'object' ? body : {};
}

const arr = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** Label for a grouped metric: the service returns the name when it resolved
 *  one, and the id otherwise, so a row never renders a blank label. */
const label = (row: Any): string =>
  String(row?.name ?? row?.category ?? row?.method ?? row?.status ?? row?.department ?? row?.doctor ?? row?.branch ?? row?.item ?? '');

const pairs = (value: unknown): Array<{ name: string; value: number }> =>
  arr<Any>(value).map((row) => ({
    name: label(row),
    value: num(row?.value ?? row?.count ?? row?.total ?? row?.amount ?? row?.revenue),
  }));

const trend = (value: unknown): Array<{ date: string; value: number }> =>
  arr<Any>(value).map((row) => ({ date: String(row?.date ?? ''), value: num(row?.value ?? row?.count ?? row?.amount) }));

export function clinicalData(body: Any) {
  const k = (body.kpis ?? {}) as Any;
  return {
    totalAppointments: num(k.totalAppointments),
    completed: num(k.completedAppointments),
    cancelled: num(k.cancelledAppointments),
    noShow: num(k.noShowAppointments),
    totalVisits: num(k.totalVisits),
    completionRate: num(k.completionRate),
    cancellationRate: num(k.cancellationRate),
    noShowRate: num(k.noShowRate),
    visitsByDepartment: pairs(k.visitsByDepartment),
    visitsByDoctor: pairs(k.visitsByDoctor),
    dailyTrend: trend(k.dailyTrend ?? body.dailyTrend),
  };
}

export function patientsData(body: Any) {
  const k = (body.kpis ?? {}) as Any;
  return {
    totalPatients: num(k.totalPatients),
    newPatients: num(k.newPatients),
    returningPatients: num(k.returningPatients),
    dailyTrend: trend(k.dailyTrend),
    patientsByBranch: pairs(k.patientsByBranch),
  };
}

export function appointmentsData(body: Any) {
  const k = (body.kpis ?? {}) as Any;
  return {
    statusBreakdown: [
      { name: 'مكتمل', value: num(k.completed) },
      { name: 'قيد الانتظار', value: num(k.pending) },
      { name: 'ملغي', value: num(k.cancelled) },
      { name: 'مرفوض', value: num(k.rejected) },
      { name: 'لم يحضر', value: num(k.noShow) },
    ],
    byDoctor: pairs(k.byDoctor),
    dailyTrend: trend(k.dailyTrend),
    completionRate: num(k.completionPercentage),
    cancellationRate: num(k.cancellationPercentage),
    noShowRate: num(k.noShowPercentage),
  };
}

export function financialData(body: Any) {
  return {
    revenue: num(body.revenue),
    expenses: num(body.expenses),
    netIncome: num(body.netIncome),
    revenueByCategory: pairs(body.revenueByCategory),
    expenseByCategory: pairs(body.expensesByCategory),
    revenueTrend: trend(body.revenueTrend),
    expenseTrend: trend(body.expenseTrend),
    collectionTrend: trend(body.collectionTrend),
    accountsReceivable: num(body.ar),
    accountsPayable: num(body.ap),
  };
}

export function insuranceData(body: Any) {
  const c = (body.claims ?? {}) as Any;
  return {
    totalClaims: num(c.total),
    approvedClaims: num(c.approved),
    rejectedClaims: num(c.rejected),
    pendingClaims: num(c.draft) + num(c.ready) + num(c.submitted),
    approvalRate: num(c.approvalRate),
    rejectionRate: num(c.rejectionRate),
    claimsByStatus: [
      { name: 'مسودة', value: num(c.draft) },
      { name: 'جاهزة', value: num(c.ready) },
      { name: 'مقدمة', value: num(c.submitted) },
      { name: 'مقبولة', value: num(c.approved) },
      { name: 'مرفوضة', value: num(c.rejected) },
      { name: 'ملغاة', value: num(c.cancelled) },
    ],
    /* The endpoint reports claims by status, not by insurer, so there is no
     * insurer table to draw; an empty list keeps the section honest. */
    insurerPerformance: [] as Array<Record<string, unknown>>,
    totalClaimAmount: num(c.pendingAmount) + num(c.approvedAmount) + num(c.rejectedAmount),
    approvedAmount: num(c.approvedAmount),
    pendingAmount: num(c.pendingAmount),
  };
}

export function inventoryData(body: Any) {
  return {
    totalInventoryValue: num(body.totalValue),
    lowStockCount: num(body.lowStockCount),
    outOfStockCount: num(body.outOfStockCount),
    inventoryByCategory: arr<Any>(body.byCategory).map((row) => ({
      name: label(row),
      value: num(row?.totalValue ?? row?.value ?? row?.itemCount),
    })),
    topConsumedItems: arr<Any>(body.topConsumed).map((row) => ({
      _id: String(row?.item ?? ''),
      name: String(row?.name ?? ''),
      category: String(row?.category ?? ''),
      totalConsumed: num(row?.consumed),
      currentStock: num(row?.currentStock),
    })),
  };
}

export function treasuryData(body: Any) {
  return {
    totalCashPosition: num(body.totalCashPosition),
    treasuryAccounts: arr<Any>(body.accounts).map((row) => ({
      _id: String(row?.accountNumber ?? row?._id ?? ''),
      name: String(row?.accountName ?? row?.name ?? ''),
      balance: num(row?.balance),
      currency: String(row?.currency ?? 'EGP'),
    })),
    openSessions: num(body.openSessions),
    pendingDeposits: num(body.pendingDeposits),
    pendingTransfers: num(body.pendingTransfers),
    cashDrawerBalances: arr<Any>(body.drawerBalances).map((row) => ({
      _id: String(row?.drawer ?? row?._id ?? ''),
      name: String(row?.name ?? ''),
      branch: String(row?.branch ?? ''),
      balance: num(row?.balance),
      status: String(row?.status ?? ''),
    })),
    /* Movements are not in this payload; the cashier and accountant screens
     * show them from the treasury module itself. */
    recentMovements: [] as Array<Record<string, unknown>>,
  };
}

export function expensesData(body: Any) {
  const dash = (body.dashboard ?? {}) as Any;
  return {
    totalExpenses: num(body.totalExpenses),
    pendingExpenses: num(dash.pendingApproval),
    paidExpenses: num(dash.totalPaid),
    statusBreakdown: pairs(dash.statusBreakdown),
    expenseByCategory: pairs(body.byCategory ?? dash.categoryBreakdown),
    expenseTrend: trend(body.dailyTrend),
    topCategories: arr<Any>(body.byCategory).map((row) => ({
      _id: String(row?.category ?? ''),
      name: String(row?.name ?? row?.category ?? ''),
      totalAmount: num(row?.amount ?? row?.totalAmount),
      count: num(row?.count),
    })),
  };
}

export function executiveData(body: Any) {
  const k = (body.kpis ?? {}) as Any;
  const trends = (body.trends ?? {}) as Any;
  return {
    totalPatients: num(k.totalPatients),
    totalAppointments: num(k.totalAppointments),
    grossRevenue: num(k.grossRevenue),
    collectedAmount: num(k.collectedAmount),
    outstandingReceivables: num(k.outstandingReceivables),
    totalExpenses: num(k.totalExpenses),
    netIncome: num(k.netIncome),
    insuranceClaimsTotal: num(k.insuranceClaimsTotal ?? k.insuranceClaims),
    revenueTrend: trend(trends.revenue),
    patientTrend: trend(trends.patients),
    topDoctors: [] as Array<Record<string, unknown>>,
    topDepartments: [] as Array<Record<string, unknown>>,
    /* The API returns comparison flat ({revenue, expenses, patients,
       appointments}); the comparison card wants current/previous/change. Shape
       it here so the card never receives undefined for a period. */
    periodComparison: (() => {
      const comparison = body.comparison as Any;
      if (!comparison || typeof comparison !== 'object') return undefined;
      const hasSplit = comparison.current || comparison.previous || comparison.change;
      if (hasSplit) {
        return {
          current: (comparison.current ?? {}) as Record<string, number>,
          previous: (comparison.previous ?? {}) as Record<string, number>,
          change: (comparison.change ?? {}) as Record<string, number | null>,
        };
      }
      /* The executive endpoint answers per metric:
         {revenue: {current, previous, change}, expenses: {...}, ...} */
      const entries = Object.entries(comparison);
      if (entries.length && entries.every(([, value]) => value && typeof value === 'object')) {
        const current: Record<string, number> = {};
        const previous: Record<string, number> = {};
        const change: Record<string, number | null> = {};
        for (const [key, value] of entries) {
          const metric = value as Any;
          current[key] = typeof metric.current === 'number' ? metric.current : 0;
          previous[key] = typeof metric.previous === 'number' ? metric.previous : 0;
          change[key] = typeof metric.change === 'number' ? metric.change : null;
        }
        return { current, previous, change };
      }
      const flatCurrent: Record<string, number> = {};
      for (const [key, value] of entries) {
        if (typeof value === 'number') flatCurrent[key] = value;
      }
      return { current: flatCurrent, previous: {}, change: {} };
    })(),
  };
}

/** Rows for the three performance tables: { period, data: [...] } where each row
 *  carries the referenced id and, where the service resolved it, a name. */
export function performanceRows(body: Any, idKey: 'branch' | 'doctor' | 'department'): Any[] {
  return arr<Any>(body.data).map((row) => {
    /* Rows that carry no branch (money and visits with nothing to attribute
       them to) come back with an empty name; a blank cell reads as a bug, so
       they get an explicit label instead. */
    const label = String(row?.name ?? row?.[idKey] ?? '').trim();
    return {
      ...row,
      _id: String(row?._id ?? row?.[idKey] ?? ''),
      name: label || 'غير موزّع على فرع',
    };
  });
}
