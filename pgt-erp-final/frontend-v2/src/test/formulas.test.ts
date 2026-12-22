import { describe, it, expect } from 'vitest';
import {
  computeTripProfit, computeGstInvoice, tripClientBilled, tripVendorOwed,
  computeClientBalance, computeVendorBalance, buildClientLedger, buildVendorLedger,
  tripMarginPct, isLowMarginTrip, findTripAnomalies, buildClientCreditHeat,
  buildCashFlowEvents, computePayrollPreview, buildWhatsAppReminder, toWhatsAppNumber,
} from '../lib/formulas';

describe('canonical trip formulas (parity with v1 + backend)', () => {
  it('computes trip profit with all charge components', () => {
    // cFreight + WSC + clientHalting - vFreight + munshiyana - vendorHalting - vendorWSC
    expect(computeTripProfit({ cFr: 205000, wsc: 1200, ch: 3000, vFr: 140000, mu: 2500, vh: 1000, vwsc: 800 }))
      .toBe(69900);
    // localShift cancels out — not in profit formula
    expect(computeTripProfit({ cFr: 100000, vFr: 60000 })).toBe(40000);
  });

  it('applies the exact GST invoice sequence', () => {
    // subTotal = 100000 + 5000 = 105000; gst = 16800; total = 121800
    // incomeTax = 7308; gstDeduction = 3360; net = 111132
    expect(computeGstInvoice({ cFreight: 100000, clientHalting: 5000, gstPct: 16, isGSTInvoice: true, gstDeduct20: true }))
      .toEqual({ gstAmount: 16800, gstDeduction: 3360, incomeTax: 7308, totalInvoice: 121800, invoiceTotal: 111132 });
    // Full GST always added before 20% deduction
    expect(computeGstInvoice({ cFreight: 100000, isGSTInvoice: true, gstDeduct20: true }).invoiceTotal)
      .toBe(100000 + 16000 - Math.round(116000 * 0.06) - 3200); // 105840
    expect(computeGstInvoice({ cFreight: 100000, isGSTInvoice: false }))
      .toEqual({ gstAmount: 0, gstDeduction: 0, incomeTax: 0, invoiceTotal: 100000, totalInvoice: 100000 });
  });

  it('computes billed/owed amounts and live balances', () => {
    const trip = {
      client: 'A', broker: 'B', status: 'Delivered', cFreight: 100000, clientHalting: 5000,
      weightStationCharges: 2000, vFreight: 60000, vendorHalting: 1000, vendorWeightStation: 500, munshiyana: 2000,
      isGSTInvoice: true, invoiceTotal: 111132,
    };
    expect(tripClientBilled(trip)).toBe(111132);
    expect(tripVendorOwed(trip)).toBe(59500);
    expect(computeClientBalance({ id: 'c1', name: 'A', ob: 10000 }, [trip], [{ clientId: 'c1', amount: 20000 }])).toBe(101132);
    expect(computeVendorBalance({ id: 'v1', name: 'B', ob: 5000 }, [trip], [{ vendorId: 'v1', amount: 10000 }])).toBe(54500);
    // Booked trips are not billed
    expect(computeClientBalance({ id: 'c1', name: 'A', ob: 0 }, [{ ...trip, status: 'Booked' }], [])).toBe(0);
  });

  it('builds running ledgers with GST and munshiyana detail', () => {
    const trips = [
      { id: 1, date: '2026-11-01', client: 'A', broker: 'B', status: 'Delivered', cFreight: 100000, clientHalting: 5000, weightStationCharges: 2000, vFreight: 60000, vendorHalting: 1000, vendorWeightStation: 500, munshiyana: 2000, builty: 'BL1', vehicle: 'V1', product: 'Feed', route: 'R1' },
    ];
    const payments = [{ id: 9, date: '2026-11-05', clientId: 'c1', vendorId: 'v1', amount: 30000, method: 'Cash' }];
    const cl = buildClientLedger({ id: 'c1', name: 'A', ob: 10000 }, trips, payments);
    expect(cl.map(e => e.balance)).toEqual([10000, 117000, 87000]);
    expect(cl[1].vno).toBe('INV-BL1');
    const vl = buildVendorLedger({ id: 'v1', name: 'B', ob: 0 }, trips, payments);
    expect(vl.map(e => e.balance)).toEqual([59500, 29500]);
    expect(vl[0].munshiyana).toBe(2000);
    expect(vl[0].debit).toBe(59500);
  });

  it('computes margin and duplicate/margin anomaly warnings', () => {
    const t = { cFreight: 100000, profit: 6000 };
    expect(tripMarginPct(t)).toBe(6);
    expect(isLowMarginTrip(t)).toBe(true);
    expect(isLowMarginTrip({ cFreight: 100000, profit: 10000 })).toBe(false);
    const existing = [{ id: 5, date: '2026-12-21', client: 'A', vehicle: 'V1', cFreight: 100000, builty: 'B1' }];
    const res = findTripAnomalies({ date: '2026-12-21', client: 'A', vehicle: 'V1', cFreight: 100000, vFreight: 96000, profit: 4000 }, existing);
    expect(res.blockers.length).toBe(1);
    expect(res.warnings.some(w => w.includes('Low projected margin'))).toBe(true);
    expect(findTripAnomalies({ date: '2026-12-21', client: 'A', vehicle: 'V1', cFreight: 100000 }, existing, 5).blockers.length).toBe(0);
  });

  it('computes credit heat, cash flow running balance and payroll preview', () => {
    const heat = buildClientCreditHeat([{ id: 'c1', name: 'A', balance: 100000, creditDays: 30 }], [{ client: 'A', status: 'Delivered', date: '2026-01-01', cFreight: 100000 }]);
    expect(heat[0].band).toBe('critical');
    expect(heat[0].overdueBy).toBeGreaterThan(45);
    const cash = buildCashFlowEvents({
      expenses: [{ id: 1, date: '2026-12-01', cat: 'Rent', desc: 'Office', amt: 20000, type: 'out' }],
      payments: [
        { id: 2, date: '2026-12-02', clientId: 'c1', amount: 50000 },
        { id: 3, date: '2026-12-03', vendorId: 'v1', amount: 15000 },
      ],
      clients: [{ id: 'c1', name: 'A' }], vendors: [{ id: 'v1', name: 'B' }],
    });
    expect(cash.totIn).toBe(50000);
    expect(cash.totOut).toBe(35000);
    expect(cash.netFlow).toBe(15000);
    expect(cash.events[0].runBal).toBe(15000);
    expect(cash.catBreakdown['Rent']).toBe(20000);
    const pr = computePayrollPreview([{ name: 'X', salary: 50000, advance: 45000, deduction: 5000 }]);
    expect(pr.rows[0].advanceDeducted).toBe(45000);
    expect(pr.rows[0].netPay).toBe(0);
    expect(toWhatsAppNumber('0300-1234567')).toBe('923001234567');
    expect(buildWhatsAppReminder({ name: 'A', phone: '0300-1234567' }, { balance: 25000 }).url).toContain('wa.me/923001234567');
  });
});
