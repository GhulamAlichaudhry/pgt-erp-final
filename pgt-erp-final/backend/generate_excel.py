#!/usr/bin/env python3
"""
PGT International ERP — Excel Report Generator
Uses xlsxwriter for professional, beautifully formatted Excel workbooks.
Called by the Node.js backend; receives JSON data via stdin, writes xlsx to stdout.
"""
import sys
import json
import xlsxwriter
import io
from datetime import datetime

# ── COMPANY INFO ────────────────────────────────────────────────
CO = {
    'name':    'PGT International (Private) Limited',
    'ntn':     'B223032',
    'phone':   '0300-1210706',
    'email':   'ceo@pgtinternational.com',
    'address': 'PGT Building, Al-Aziz Block, Pakpattan Road, Sahiwal',
}

# ── COLOUR PALETTE ──────────────────────────────────────────────
NAVY    = '#1B2A4A'
NAVY2   = '#0F1C34'
AMBER   = '#D97706'
AMBER2  = '#F59E0B'
GREEN   = '#166534'
RED     = '#DC2626'
WHITE   = '#FFFFFF'
LIGHT   = '#F8FAFC'
LIGHT2  = '#F0F4F9'
BORDER  = '#E2E8F0'
MUTED   = '#64748B'
ROW_ALT = '#F8FAFC'
GOLD    = '#FEF3C7'
GREEN_L = '#F0FDF4'
RED_L   = '#FEF2F2'
GREEN_D = '#86EFAC'
RED_D   = '#FCA5A5'

def pkr(v):
    try:
        n = float(v or 0)
        return f"Rs {n:,.0f}"
    except:
        return "—"

def n(v):
    try: return float(v or 0)
    except: return 0.0

class PGTExcelReport:
    def __init__(self, data):
        self.data = data
        self.output = io.BytesIO()
        self.wb = xlsxwriter.Workbook(self.output, {
            'in_memory': True,
            'strings_to_numbers': False,
            'default_date_format': 'dd-mmm-yyyy',
        })
        self._init_formats()

    def _init_formats(self):
        wb = self.wb

        def fmt(**kw):
            return wb.add_format(kw)

        # ── HEADER FORMATS ──
        self.f_co_name = fmt(
            bold=True, font_size=18, font_color=WHITE,
            bg_color=NAVY2, align='left', valign='vcenter',
            left=1, left_color=AMBER,
        )
        self.f_co_info = fmt(
            font_size=9, font_color='#94A3B8', italic=True,
            bg_color=NAVY2, align='left', valign='vcenter',
            indent=1,
        )
        self.f_rpt_title = fmt(
            bold=True, font_size=13, font_color=WHITE,
            bg_color=AMBER, align='left', valign='vcenter',
            indent=1,
        )
        self.f_rpt_date = fmt(
            font_size=9, font_color=WHITE, italic=True,
            bg_color=AMBER, align='right', valign='vcenter',
            indent=1,
        )
        self.f_blank = fmt(bg_color=LIGHT2)

        # ── KPI BOX FORMATS ──
        def kpi_fmt(accent, value=False):
            if value:
                return fmt(
                    bold=True, font_size=16, font_color=accent,
                    bg_color=LIGHT, align='right', valign='vcenter',
                    num_format='#,##0', indent=1,
                    right=1, right_color=BORDER,
                    bottom=6, bottom_color=accent,
                )
            else:
                return fmt(
                    bold=True, font_size=8, font_color=MUTED,
                    bg_color=LIGHT, align='left', valign='bottom',
                    indent=1,
                    left=6, left_color=accent,
                    bottom=1, bottom_color=BORDER,
                )

        self.f_kpi_lbl  = [kpi_fmt(NAVY), kpi_fmt(AMBER), kpi_fmt(GREEN), kpi_fmt(RED)]
        self.f_kpi_val  = [kpi_fmt(NAVY, True), kpi_fmt(AMBER, True), kpi_fmt(GREEN, True), kpi_fmt(RED, True)]
        self.f_kpi_lbl_s= fmt(bold=True, font_size=8, font_color=MUTED, bg_color=LIGHT, align='right', valign='bottom', indent=1, right=1, right_color=BORDER, bottom=1, bottom_color=BORDER)
        self.f_kpi_val_s= fmt(bold=True, font_size=14, font_color=MUTED, bg_color=LIGHT, align='right', valign='vcenter', indent=1, right=1, right_color=BORDER, bottom=6, bottom_color=MUTED)

        # ── SECTION / COL HEADERS ──
        self.f_sec = fmt(
            bold=True, font_size=10, font_color=NAVY,
            bg_color=LIGHT2, align='left', valign='vcenter',
            indent=1,
            left=6, left_color=AMBER,
            bottom=6, bottom_color=AMBER,
        )
        self.f_col_h = fmt(
            bold=True, font_size=9, font_color=WHITE,
            bg_color=NAVY, align='center', valign='vcenter',
            border=1, border_color='#2D3F5E',
            bottom=6, bottom_color=AMBER2,
        )
        self.f_col_hr = fmt(
            bold=True, font_size=9, font_color=WHITE,
            bg_color=NAVY, align='right', valign='vcenter',
            indent=1, border=1, border_color='#2D3F5E',
            bottom=6, bottom_color=AMBER2,
        )

        # ── DATA ROWS ──
        def data_fmt(alt=False, bold=False, align='left', color=None, num_fmt=None, small=False):
            props = dict(
                font_size=9 if small else 10,
                font_color=color or (NAVY if bold else '#1E293B'),
                bold=bold,
                bg_color=ROW_ALT if alt else WHITE,
                align=align, valign='vcenter',
                border=1, border_color=BORDER,
            )
            if align in ('right', 'center'):
                props['indent'] = 1
            else:
                props['indent'] = 1
            if num_fmt:
                props['num_format'] = num_fmt
            return fmt(**props)

        self.f_data     = [data_fmt(False), data_fmt(True)]
        self.f_data_b   = [data_fmt(False, bold=True), data_fmt(True, bold=True)]
        self.f_data_r   = [data_fmt(False, align='right'), data_fmt(True, align='right')]
        self.f_data_sm  = [data_fmt(False, small=True, color=MUTED), data_fmt(True, small=True, color=MUTED)]
        self.f_money_n  = [data_fmt(False, bold=True, align='right', color=NAVY, num_fmt='#,##0'),
                           data_fmt(True,  bold=True, align='right', color=NAVY, num_fmt='#,##0')]
        self.f_money_g  = [data_fmt(False, bold=True, align='right', color=GREEN, num_fmt='#,##0'),
                           data_fmt(True,  bold=True, align='right', color=GREEN, num_fmt='#,##0')]
        self.f_money_r  = [data_fmt(False, bold=True, align='right', color=RED,  num_fmt='#,##0'),
                           data_fmt(True,  bold=True, align='right', color=RED,  num_fmt='#,##0')]
        self.f_money_a  = [data_fmt(False, bold=True, align='right', color='#B45309', num_fmt='#,##0'),
                           data_fmt(True,  bold=True, align='right', color='#B45309', num_fmt='#,##0')]
        self.f_status_g = data_fmt(False, bold=True, color=GREEN)
        self.f_status_r = data_fmt(False, bold=True, color=RED)
        self.f_status_a = data_fmt(False, bold=True, color='#B45309')

        # ── TOTAL ROW ──
        def tot_fmt(color=WHITE, num_fmt=None, align='right'):
            props = dict(
                bold=True, font_size=11, font_color=color,
                bg_color=NAVY2, align=align, valign='vcenter',
                indent=1, top=6, top_color=AMBER,
            )
            if num_fmt:
                props['num_format'] = num_fmt
            return fmt(**props)

        self.f_tot_l  = tot_fmt(align='left')
        self.f_tot_r  = tot_fmt()
        self.f_tot_a  = tot_fmt(color=AMBER2, num_fmt='#,##0')
        self.f_tot_g  = tot_fmt(color=GREEN_D, num_fmt='#,##0')
        self.f_tot_r2 = tot_fmt(color=RED_D,   num_fmt='#,##0')

        # ── FOOTER ──
        self.f_footer = fmt(
            font_size=8, italic=True, font_color=MUTED,
            bg_color=LIGHT2, align='center', valign='vcenter',
            top=1, top_color=BORDER,
        )

        # ── HALTING WARNING ──
        self.f_halting = fmt(
            bold=True, font_size=9, font_color='#92400E',
            bg_color='#FEF3C7', align='left', valign='vcenter',
            indent=1, border=1, border_color='#FDE68A',
        )

    def _header(self, ws, title, ncols):
        now = datetime.now().strftime('%d %B %Y  %H:%M')
        ws.set_row(0, 28)
        ws.set_row(1, 15)
        ws.set_row(2, 22)
        ws.set_row(3, 4)

        ws.merge_range(0, 0, 0, ncols-1, f'  🚛   {CO["name"]}', self.f_co_name)
        ws.merge_range(1, 0, 1, ncols-1,
            f'     {CO["address"]}   |   📞 {CO["phone"]}   |   ✉  {CO["email"]}   |   NTN: {CO["ntn"]}',
            self.f_co_info)
        ws.merge_range(2, 0, 2, ncols-2, f'  {title}', self.f_rpt_title)
        ws.write(2, ncols-1, f'Generated: {now}  ', self.f_rpt_date)
        ws.merge_range(3, 0, 3, ncols-1, '', self.f_blank)
        return 4

    def _kpis(self, ws, r, items, ncols):
        accents = [0, 1, 2, 3]
        sp = ncols // 4
        ws.set_row(r,   13)
        ws.set_row(r+1, 24)
        ws.set_row(r+2, 4)

        for i, (label, value) in enumerate(items):
            cs = i * sp
            ce = (i+1)*sp - 1 if i < 3 else ncols - 1
            a = accents[i % 4]
            ws.merge_range(r,   cs, r,   ce, f'  {label}', self.f_kpi_lbl[a])
            if isinstance(value, (int, float)):
                ws.merge_range(r+1, cs, r+1, ce, value, self.f_kpi_val[a])
            else:
                ws.merge_range(r+1, cs, r+1, ce, str(value), self.f_kpi_val_s)
        ws.merge_range(r+2, 0, r+2, ncols-1, '', self.f_blank)
        return r + 3

    def _section(self, ws, r, label, ncols):
        ws.merge_range(r, 0, r, ncols-1, f'  {label}', self.f_sec)
        ws.set_row(r, 18)
        return r + 1

    def _footer(self, ws, r, ncols):
        r += 1
        ws.merge_range(r, 0, r, ncols-1,
            f'{CO["name"]}  ·  NTN: {CO["ntn"]}  ·  {CO["phone"]}  ·  '
            f'{CO["email"]}  ·  {CO["address"]}  ·  Confidential — Internal Use Only',
            self.f_footer)
        return r

    def _col_headers(self, ws, r, headers, right_from=None):
        ws.set_row(r, 18)
        for c, h in enumerate(headers):
            f = self.f_col_hr if (right_from is not None and c >= right_from) else self.f_col_h
            ws.write(r, c, h, f)
        return r + 1

    def _blank_row(self, ws, r, ncols):
        ws.merge_range(r, 0, r, ncols-1, '', self.f_blank)
        ws.set_row(r, 4)
        return r + 1

    # ══════════════════════════════════════════════════════════════
    # SHEET 1 — EXECUTIVE SUMMARY
    # ══════════════════════════════════════════════════════════════
    def sheet_summary(self):
        trips   = self.data.get('trips', [])
        clients = self.data.get('clients', [])
        vendors = self.data.get('vendors', [])
        fleet   = self.data.get('fleet', [])
        staff   = self.data.get('staff', [])
        expenses= self.data.get('expenses', [])

        ws = self.wb.add_worksheet('📊 Summary')
        ws.hide_gridlines(2)
        NC = 8
        ws.set_column(0, 0, 26)
        ws.set_column(1, 2, 14)
        ws.set_column(3, 4, 12)
        ws.set_column(5, 7, 16)

        tot_rev  = sum(n(t.get('cFreight')) for t in trips)
        tot_prof = sum(n(t.get('profit'))   for t in trips)
        tot_recv = sum(n(c.get('balance'))  for c in clients)
        tot_pay  = sum(n(v.get('balance'))  for v in vendors)
        exp_in   = sum(n(e.get('amt')) for e in expenses if e.get('type')=='in')
        exp_out  = sum(n(e.get('amt')) for e in expenses if e.get('type')=='out')
        gross_sal= sum(n(e.get('salary'))   for e in staff)
        halt_total = sum(n(t.get('haltingCharges')) for t in trips)

        r = self._header(ws, 'EXECUTIVE SUMMARY — BUSINESS OVERVIEW', NC)
        r = self._kpis(ws, r, [
            ('Total Revenue (Rs)',    tot_rev),
            ('Net Profit (Rs)',       tot_prof),
            ('Receivable (Rs)',       tot_recv),
            ('Payable (Rs)',          tot_pay),
        ], NC)

        # Operations
        r = self._section(ws, r, '📦  OPERATIONS', NC)
        r = self._col_headers(ws, r, ['Metric','','','Value','','Notes','',''], 3)
        ops = [
            ('Total Trips', len(trips),
             f"Paid:{sum(1 for t in trips if t.get('status')=='Paid')} | Transit:{sum(1 for t in trips if t.get('status')=='In Transit')} | Delivered:{sum(1 for t in trips if t.get('status')=='Delivered')}"),
            ('Client Revenue (Rs)', tot_rev, f'Across {len(trips)} trips'),
            ('Net Profit (Rs)', tot_prof, f"{(tot_prof/tot_rev*100):.1f}% margin" if tot_rev else '0%'),
            ('Vendor / Broker Cost', sum(n(t.get('vFreight')) for t in trips), 'Freight paid to brokers & transporters'),
            ('Halting Charges Total', halt_total, 'Paid by vehicle owners — not PGT cost'),
            ('Fleet Size', len(fleet),
             f"Available:{sum(1 for f in fleet if f.get('status')=='Available')} | On Trip:{sum(1 for f in fleet if f.get('status')=='On Trip')} | Maint:{sum(1 for f in fleet if f.get('status')=='Maintenance')}"),
        ]
        for i, (lbl, val, note) in enumerate(ops):
            a = i % 2
            ws.merge_range(r, 0, r, 2, lbl, self.f_data_b[a])
            ws.merge_range(r, 3, r, 4, val if isinstance(val, str) else val, self.f_money_n[a])
            ws.merge_range(r, 5, r, 7, note, self.f_data_sm[a])
            ws.set_row(r, 16)
            r += 1

        r = self._blank_row(ws, r, NC)

        # Finance
        r = self._section(ws, r, '💰  FINANCE & ACCOUNTS', NC)
        r = self._col_headers(ws, r, ['Metric','','','Value','','Notes','',''], 3)
        fin = [
            ('Total Receivable (Rs)', tot_recv, f"{sum(1 for c in clients if n(c.get('balance'))>0)} clients with outstanding"),
            ('Total Payable (Rs)',     tot_pay,  f"{sum(1 for v in vendors if n(v.get('balance'))>0)} vendors pending"),
            ('Net Position (Rs)',      tot_recv - tot_pay, 'Receivable minus Payable'),
            ('Office Cash In',         exp_in,   'Cash received in office register'),
            ('Office Cash Out',        exp_out,  'Expenses paid from office cash'),
            ('Net Office Cash',        exp_in - exp_out, 'Closing balance'),
        ]
        for i, (lbl, val, note) in enumerate(fin):
            a = i % 2
            ws.merge_range(r, 0, r, 2, lbl, self.f_data_b[a])
            mf = self.f_money_r[a] if isinstance(val, (int,float)) and val < 0 else self.f_money_n[a]
            ws.merge_range(r, 3, r, 4, val, mf)
            ws.merge_range(r, 5, r, 7, note, self.f_data_sm[a])
            ws.set_row(r, 16)
            r += 1

        r = self._blank_row(ws, r, NC)

        # Top clients
        r = self._section(ws, r, '🏆  TOP 5 CLIENTS BY REVENUE', NC)
        r = self._col_headers(ws, r, ['#','Client Name','','','Trips','Revenue (Rs)','Outstanding (Rs)',''], 4)
        cl_rev = {}
        for t in trips:
            cl_rev[t.get('client','')] = cl_rev.get(t.get('client',''), {'trips':0,'rev':0})
            cl_rev[t['client']]['trips'] += 1
            cl_rev[t['client']]['rev'] += n(t.get('cFreight'))
        top = sorted(cl_rev.items(), key=lambda x: -x[1]['rev'])[:5]
        for i, (nm, d) in enumerate(top):
            a = i % 2
            cl = next((c for c in clients if c.get('name')==nm), {})
            ws.write(r, 0, i+1, self.f_data_r[a])
            ws.merge_range(r, 1, r, 3, nm, self.f_data_b[a])
            ws.write(r, 4, d['trips'], self.f_data_r[a])
            ws.write(r, 5, d['rev'], self.f_money_n[a])
            ws.merge_range(r, 6, r, 7, n(cl.get('balance',0)), self.f_money_g[a])
            ws.set_row(r, 16)
            r += 1

        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 2 — LOG BOOK
    # ══════════════════════════════════════════════════════════════
    def sheet_logbook(self):
        trips = self.data.get('trips', [])
        ws = self.wb.add_worksheet('📦 Log Book')
        ws.hide_gridlines(2)

        COLS = ['#','Date','Vehicle','Type','Client','Broker/Vendor','Builty #','BL #','Product',
                'Route','Wt(T)','P.Freight/T','Lump Sum','Co. Freight','V.Freight/T','V.Lump Sum',
                'V. Freight','Munshiyana','L/Shift','Halting Chg','Net Profit','Status']
        WCH  = [4,  10,   10,      13,     20,      18,            8,          10,    12,
                28,   8,   10,       10,      13,       10,         10,
                13,          10,         10,       10,            13,          10]
        NC = len(COLS)

        for c, w in enumerate(WCH):
            ws.set_column(c, c, w)

        tot_rev  = sum(n(t.get('cFreight')) for t in trips)
        tot_prof = sum(n(t.get('profit'))   for t in trips)
        tot_halt = sum(n(t.get('haltingCharges')) for t in trips)

        r = self._header(ws, 'LOG BOOK — COMPLETE TRIP REGISTER', NC)
        r = self._kpis(ws, r, [
            ('Total Trips',       len(trips)),
            ('Revenue (Rs)',      tot_rev),
            ('Net Profit (Rs)',   tot_prof),
            (f'Margin %', f'{tot_rev and tot_prof/tot_rev*100:.1f}%'),
        ], NC)

        # Halting note
        if tot_halt > 0:
            ws.merge_range(r, 0, r, NC-1,
                f'  ℹ  Total Halting Charges: Rs {tot_halt:,.0f}  — Paid by vehicle owners, not deducted from PGT profit',
                self.f_halting)
            ws.set_row(r, 15)
            r += 1

        r = self._col_headers(ws, r, COLS, 10)

        for i, t in enumerate(trips):
            a = i % 2
            fm = t.get('freightMode','perTon')   # perTon or lumpSum
            vfm= t.get('vFreightMode','perTon')
            ws.write(r, 0,  i+1,                               self.f_data_sm[a])
            ws.write(r, 1,  t.get('date',''),                  self.f_data[a])
            ws.write(r, 2,  t.get('vehicle',''),               self.f_data_b[a])
            ws.write(r, 3,  t.get('vtype',''),                 self.f_data_sm[a])
            ws.write(r, 4,  str(t.get('client','')).split(',')[0], self.f_data[a])
            ws.write(r, 5,  str(t.get('broker','')),           self.f_data_sm[a])
            ws.write(r, 6,  str(t.get('builty','')),           self.f_data[a])
            ws.write(r, 7,  str(t.get('bl','')),               self.f_data_sm[a])
            ws.write(r, 8,  t.get('product',''),               self.f_data[a])
            ws.write(r, 9,  t.get('route',''),                 self.f_data_sm[a])
            ws.write(r, 10, n(t.get('weight')) if t.get('weight') else '', self.f_data_r[a])
            # Client freight columns
            if fm == 'perTon':
                ws.write(r, 11, n(t.get('cRate',0)),           self.f_money_n[a])
                ws.write(r, 12, '',                             self.f_data[a])
            else:
                ws.write(r, 11, '',                             self.f_data[a])
                ws.write(r, 12, n(t.get('cFreight',0)),        self.f_money_n[a])
            ws.write(r, 13, n(t.get('cFreight',0)),            self.f_money_a[a])
            # Vendor freight columns
            if vfm == 'perTon':
                ws.write(r, 14, n(t.get('vRate',0)),           self.f_money_n[a])
                ws.write(r, 15, '',                             self.f_data[a])
            else:
                ws.write(r, 14, '',                             self.f_data[a])
                ws.write(r, 15, n(t.get('vFreight',0)),        self.f_money_n[a])
            ws.write(r, 16, n(t.get('vFreight',0)),            self.f_money_r[a])
            ws.write(r, 17, n(t.get('munshiyana',0)),          self.f_data_r[a])
            ws.write(r, 18, n(t.get('localShift',0)),          self.f_data_r[a])
            ws.write(r, 19, n(t.get('haltingCharges',0)),      self.f_money_a[a])
            pf = n(t.get('profit',0))
            ws.write(r, 20, pf, self.f_money_g[a] if pf >= 0 else self.f_money_r[a])
            ws.write(r, 21, t.get('status',''),                self.f_data[a])
            ws.set_row(r, 15)
            r += 1

        # Total row
        tot_vf = sum(n(t.get('vFreight')) for t in trips)
        tot_mu = sum(n(t.get('munshiyana')) for t in trips)
        tot_ls = sum(n(t.get('localShift')) for t in trips)
        tot_row = ['','',f'  TOTAL  ({len(trips)} trips)','','','','','','','','','','',
                   tot_rev,'','',tot_vf,tot_mu,tot_ls,tot_halt,tot_prof,'']
        for c, v in enumerate(tot_row):
            if c == 13: ws.write(r, c, v, self.f_tot_a)
            elif c == 20: ws.write(r, c, v, self.f_tot_g if tot_prof>=0 else self.f_tot_r2)
            elif c == 19: ws.write(r, c, v, self.f_tot_a)
            elif isinstance(v, (int, float)) and v: ws.write(r, c, v, self.f_tot_r)
            else: ws.write(r, c, v if v else '', self.f_tot_l if c==2 else self.f_tot_r)
        r += 1

        r = self._footer(ws, r, NC)
        ws.set_zoom(85)

    # ══════════════════════════════════════════════════════════════
    # SHEET 3 — CLIENTS RECEIVABLE
    # ══════════════════════════════════════════════════════════════
    def sheet_clients(self):
        clients = self.data.get('clients', [])
        trips   = self.data.get('trips', [])
        ws = self.wb.add_worksheet('👥 Clients')
        ws.hide_gridlines(2)

        COLS = ['#','Client Name','Contact','Phone','Email','Address','Credit Days',
                'Opening Bal.','Trips','Total Billed','Outstanding Balance']
        WCH  = [4,   26,           14,       12,      18,     24,        10,
                14,            6,      15,             17]
        NC = len(COLS)
        for c, w in enumerate(WCH): ws.set_column(c, c, w)

        tot_recv = sum(n(c.get('balance')) for c in clients)
        r = self._header(ws, 'CLIENTS — RECEIVABLE ACCOUNTS', NC)
        r = self._kpis(ws, r, [
            ('Total Clients',          len(clients)),
            ('Total Receivable (Rs)',   tot_recv),
            ('With Balance',           sum(1 for c in clients if n(c.get('balance'))>0)),
            ('Long-Term Credit (45d+)',sum(1 for c in clients if n(c.get('creditDays',0))>45)),
        ], NC)
        r = self._col_headers(ws, r, COLS, 6)

        tot_billed = 0
        for i, cl in enumerate(clients):
            a = i % 2
            cl_trips = [t for t in trips if t.get('client') == cl.get('name')]
            # Total Billed = cFreight + clientHalting + weightStationCharges per trip
            cl_rev = sum(
                n(t.get('cFreight')) + n(t.get('clientHalting')) + n(t.get('weightStationCharges'))
                for t in cl_trips
            )
            tot_billed += cl_rev
            bal = n(cl.get('balance',0))
            ws.write(r, 0,  i+1,                         self.f_data_r[a])
            ws.write(r, 1,  cl.get('name',''),            self.f_data_b[a])
            ws.write(r, 2,  cl.get('contact',''),         self.f_data[a])
            ws.write(r, 3,  cl.get('phone',''),           self.f_data_sm[a])
            ws.write(r, 4,  cl.get('email',''),           self.f_data_sm[a])
            ws.write(r, 5,  cl.get('address',''),         self.f_data_sm[a])
            ws.write(r, 6,  n(cl.get('creditDays',0)),    self.f_data_r[a])
            ws.write(r, 7,  n(cl.get('ob',0)),            self.f_money_n[a])
            ws.write(r, 8,  len(cl_trips),                self.f_data_r[a])
            ws.write(r, 9,  cl_rev,                       self.f_money_n[a])
            ws.write(r, 10, bal, self.f_money_g[a] if bal > 0 else self.f_data_r[a])
            ws.set_row(r, 16)
            r += 1

        # Total
        for c in range(NC):
            if c == 1: ws.write(r, c, f'  {len(clients)} clients', self.f_tot_l)
            elif c == 9: ws.write(r, c, tot_billed, self.f_tot_a)
            elif c == 10: ws.write(r, c, tot_recv, self.f_tot_g)
            else: ws.write(r, c, '', self.f_tot_r)
        r += 1
        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 4 — VENDORS PAYABLE
    # ══════════════════════════════════════════════════════════════
    def sheet_vendors(self):
        vendors = self.data.get('vendors', [])
        trips   = self.data.get('trips', [])
        ws = self.wb.add_worksheet('🏠 Vendors')
        ws.hide_gridlines(2)

        COLS = ['#','Vendor / Broker Name','Type','Phone','Bank','Trips','Freight Paid','Outstanding Payable']
        WCH  = [4,   26,                    12,     12,     18,    7,      15,             18]
        NC = len(COLS)
        for c, w in enumerate(WCH): ws.set_column(c, c, w)

        tot_pay = sum(n(v.get('balance')) for v in vendors)
        r = self._header(ws, 'VENDORS / BROKERS — PAYABLE ACCOUNTS', NC)
        r = self._kpis(ws, r, [
            ('Total Vendors',       len(vendors)),
            ('Total Payable (Rs)',   tot_pay),
            ('Brokers',             sum(1 for v in vendors if v.get('type')=='broker')),
            ('Transporters',        sum(1 for v in vendors if v.get('type')=='transporter')),
        ], NC)
        r = self._col_headers(ws, r, COLS, 5)

        tot_vf = 0
        for i, v in enumerate(vendors):
            a = i % 2
            vt = [t for t in trips if t.get('broker') == v.get('name')]
            # Vendor total = vFreight + vendorHalting + vendorWeightStation − munshiyana
            vf = sum(
                n(t.get('vFreight')) + n(t.get('vendorHalting')) + n(t.get('vendorWeightStation')) - n(t.get('munshiyana'))
                for t in vt
            )
            tot_vf += vf
            bal = n(v.get('balance',0))
            ws.write(r, 0, i+1,                   self.f_data_r[a])
            ws.write(r, 1, v.get('name',''),       self.f_data_b[a])
            ws.write(r, 2, v.get('type','broker'), self.f_data[a])
            ws.write(r, 3, v.get('phone',''),      self.f_data_sm[a])
            ws.write(r, 4, v.get('bank',''),       self.f_data_sm[a])
            ws.write(r, 5, len(vt),                self.f_data_r[a])
            ws.write(r, 6, vf,                     self.f_money_n[a])
            ws.write(r, 7, bal, self.f_money_r[a] if bal > 0 else self.f_data_r[a])
            ws.set_row(r, 16)
            r += 1

        for c in range(NC):
            if c == 1: ws.write(r, c, f'  {len(vendors)} vendors', self.f_tot_l)
            elif c == 6: ws.write(r, c, tot_vf, self.f_tot_a)
            elif c == 7: ws.write(r, c, tot_pay, self.f_tot_r2)
            else: ws.write(r, c, '', self.f_tot_r)
        r += 1
        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 5 — FLEET
    # ══════════════════════════════════════════════════════════════
    def sheet_fleet(self):
        fleet = self.data.get('fleet', [])
        trips = self.data.get('trips', [])
        ws = self.wb.add_worksheet('🚛 Fleet')
        ws.hide_gridlines(2)

        COLS = ['#','Reg. No.','Vehicle Type','Year','Owner','Broker','Trips','Ins. Expiry','Status','Notes']
        WCH  = [4,   11,        16,             7,     13,     20,      6,      13,           11,      20]
        NC = len(COLS)
        for c, w in enumerate(WCH): ws.set_column(c, c, w)

        from datetime import datetime as dt
        today = dt.now()
        in60  = [v for v in fleet if v.get('ins') and
                 (dt.fromisoformat(v['ins'][:10]) - today).days <= 60]

        r = self._header(ws, 'FLEET MANAGEMENT — VEHICLE REGISTER', NC)
        r = self._kpis(ws, r, [
            ('Total Vehicles',    len(fleet)),
            ('Available',         sum(1 for f in fleet if f.get('status')=='Available')),
            ('On Trip',           sum(1 for f in fleet if f.get('status')=='On Trip')),
            ('Insurance Alerts',  len(in60)),
        ], NC)

        if in60:
            ws.merge_range(r, 0, r, NC-1,
                f'  ⚠  Insurance expiring within 60 days: {", ".join(v.get("reg","") for v in in60)}',
                self.f_halting)
            ws.set_row(r, 15)
            r += 1

        r = self._col_headers(ws, r, COLS, 6)

        for i, v in enumerate(fleet):
            a = i % 2
            vt = sum(1 for t in trips if t.get('vehicle') == v.get('reg'))
            st = v.get('status','')
            sf = self.f_status_g if st=='Available' else self.f_status_a if st=='On Trip' else self.f_status_r
            ws.write(r, 0, i+1,               self.f_data_r[a])
            ws.write(r, 1, v.get('reg',''),   self.f_data_b[a])
            ws.write(r, 2, v.get('type',''),  self.f_data[a])
            ws.write(r, 3, v.get('yr',''),    self.f_data_r[a])
            ws.write(r, 4, v.get('owner',''), self.f_data[a])
            ws.write(r, 5, v.get('broker','') or '—', self.f_data_sm[a])
            ws.write(r, 6, vt,                self.f_data_r[a])
            ins = v.get('ins','') or '—'
            ws.write(r, 7, ins,               self.f_halting if v in in60 else self.f_data_sm[a])
            ws.write(r, 8, st,                sf)
            ws.write(r, 9, v.get('notes','') or '', self.f_data_sm[a])
            ws.set_row(r, 16)
            r += 1

        avail = sum(1 for f in fleet if f.get('status')=='Available')
        on_trip = sum(1 for f in fleet if f.get('status')=='On Trip')
        maint = sum(1 for f in fleet if f.get('status')=='Maintenance')
        labels = [f'Fleet:{len(fleet)}','','',f'Avail:{avail}','',f'OnTrip:{on_trip}','',f'Maint:{maint}','','']
        for c, v in enumerate(labels):
            ws.write(r, c, v, self.f_tot_l if v else self.f_tot_r)
        r += 1
        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 6 — STAFF & PAYROLL
    # ══════════════════════════════════════════════════════════════
    def sheet_staff(self):
        staff   = self.data.get('staff', [])
        payroll = self.data.get('payroll', [])
        ws = self.wb.add_worksheet('👤 Staff')
        ws.hide_gridlines(2)

        COLS = ['ID','Name','Position','Department','Phone','Gross Salary',
                'Advance Bal.','Deduction','Net Pay','Bank','Account #','Join Date','Status']
        WCH  = [8,   18,    18,         13,           11,   13,
                12,            11,         12,       14,    14,           10,          9]
        NC = len(COLS)
        for c, w in enumerate(WCH): ws.set_column(c, c, w)

        gross_t = sum(n(e.get('salary'))    for e in staff)
        adv_t   = sum(n(e.get('advance'))   for e in staff)
        ded_t   = sum(n(e.get('deduction')) for e in staff)

        r = self._header(ws, 'STAFF & PAYROLL — HUMAN RESOURCES', NC)
        r = self._kpis(ws, r, [
            ('Active Staff',         sum(1 for e in staff if e.get('status')=='Active')),
            ('Monthly Gross (Rs)',    gross_t),
            ('Total Advances (Rs)',   adv_t),
            ('Net Payroll (Rs)',      gross_t - ded_t),
        ], NC)
        r = self._col_headers(ws, r, COLS, 5)

        for i, e in enumerate(staff):
            a = i % 2
            net = n(e.get('salary',0)) - n(e.get('deduction',0))
            adv = n(e.get('advance',0))
            sal = n(e.get('salary',0))
            ws.write(r, 0,  e.get('id',''),      self.f_data_sm[a])
            ws.write(r, 1,  e.get('name',''),     self.f_data_b[a])
            ws.write(r, 2,  e.get('pos',''),      self.f_data[a])
            ws.write(r, 3,  e.get('dept',''),     self.f_data[a])
            ws.write(r, 4,  e.get('phone',''),    self.f_data_sm[a])
            ws.write(r, 5,  sal,                  self.f_money_g[a])
            ws.write(r, 6,  adv, self.f_money_r[a] if adv > sal else self.f_money_n[a])
            ws.write(r, 7,  n(e.get('deduction',0)), self.f_data_r[a])
            ws.write(r, 8,  net,                  self.f_money_g[a])
            ws.write(r, 9,  e.get('bank',''),     self.f_data_sm[a])
            ws.write(r, 10, e.get('acc','') or '', self.f_data_sm[a])
            ws.write(r, 11, e.get('joinDate','') or '', self.f_data_sm[a])
            st = e.get('status','')
            ws.write(r, 12, st, self.f_status_g if st=='Active' else self.f_status_r)
            ws.set_row(r, 16)
            r += 1

        for c in range(NC):
            if c == 1: ws.write(r, c, f'  {len(staff)} staff', self.f_tot_l)
            elif c == 5: ws.write(r, c, gross_t, self.f_tot_g)
            elif c == 6: ws.write(r, c, adv_t, self.f_tot_r)
            elif c == 7: ws.write(r, c, ded_t, self.f_tot_r)
            elif c == 8: ws.write(r, c, gross_t-ded_t, self.f_tot_g)
            else: ws.write(r, c, '', self.f_tot_r)
        r += 1
        r = self._blank_row(ws, r, NC)

        # Payroll history
        r = self._section(ws, r, '📅  PAYROLL RUN HISTORY', NC)
        r = self._col_headers(ws, r, ['Month','Run Date','Gross Total','Advances','Net Paid','Staff','Status','','','','','',''], 2)
        for i, p in enumerate(payroll):
            a = i % 2
            ws.write(r, 0,  p.get('month',''),   self.f_data_b[a])
            ws.write(r, 1,  p.get('date',''),     self.f_data[a])
            ws.write(r, 2,  n(p.get('gross',0)), self.f_money_n[a])
            ws.write(r, 3,  n(p.get('advances',0)), self.f_data_r[a])
            ws.write(r, 4,  n(p.get('net',0)),   self.f_money_g[a])
            ws.write(r, 5,  p.get('paid',0),      self.f_data_r[a])
            ws.write(r, 6,  p.get('status',''),   self.f_status_g)
            for c in range(7, NC): ws.write(r, c, '', self.f_data[a])
            ws.set_row(r, 16)
            r += 1

        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 7 — EXPENSES
    # ══════════════════════════════════════════════════════════════
    def sheet_expenses(self):
        expenses = self.data.get('expenses', [])
        ws = self.wb.add_worksheet('💳 Expenses')
        ws.hide_gridlines(2)

        COLS = ['#','Date','Office','Category','Description','Cash In (Rs)','Cash Out (Rs)','Running Balance']
        WCH  = [4,   10,    7,        15,         36,            14,            14,              16]
        NC = len(COLS)
        for c, w in enumerate(WCH): ws.set_column(c, c, w)

        tot_in  = sum(n(e.get('amt')) for e in expenses if e.get('type')=='in')
        tot_out = sum(n(e.get('amt')) for e in expenses if e.get('type')=='out')

        r = self._header(ws, 'OFFICE EXPENSES — CASH REGISTER', NC)
        r = self._kpis(ws, r, [
            ('Total Entries',     len(expenses)),
            ('Cash In (Rs)',       tot_in),
            ('Cash Out (Rs)',      tot_out),
            ('Net Balance (Rs)',   tot_in - tot_out),
        ], NC)
        r = self._col_headers(ws, r, COLS, 5)

        for i, e in enumerate(expenses):
            a = i % 2
            is_in = e.get('type') == 'in'
            amt = n(e.get('amt',0))
            ws.write(r, 0, i+1,                      self.f_data_sm[a])
            ws.write(r, 1, e.get('date',''),          self.f_data[a])
            ws.write(r, 2, e.get('office','SWL'),     self.f_data_b[a])
            ws.write(r, 3, e.get('cat',''),           self.f_data[a])
            ws.write(r, 4, e.get('desc',''),          self.f_data_sm[a])
            ws.write(r, 5, amt if is_in else 0,       self.f_money_g[a] if is_in else self.f_data_r[a])
            ws.write(r, 6, amt if not is_in else 0,   self.f_money_r[a] if not is_in else self.f_data_r[a])
            ws.write(r, 7, n(e.get('balance',0)),     self.f_money_n[a])
            ws.set_row(r, 16)
            r += 1

        for c in range(NC):
            if c == 1: ws.write(r, c, f'  {len(expenses)} entries', self.f_tot_l)
            elif c == 4: ws.write(r, c, 'Total:', self.f_tot_l)
            elif c == 5: ws.write(r, c, tot_in,  self.f_tot_g)
            elif c == 6: ws.write(r, c, tot_out, self.f_tot_r2)
            elif c == 7: ws.write(r, c, tot_in-tot_out, self.f_tot_a)
            else: ws.write(r, c, '', self.f_tot_r)
        r += 1
        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    # ══════════════════════════════════════════════════════════════
    # SHEET 8 — P&L STATEMENT
    # ══════════════════════════════════════════════════════════════
    def sheet_pnl(self):
        trips = self.data.get('trips', [])
        staff = self.data.get('staff', [])
        ws = self.wb.add_worksheet('📈 P&L')
        ws.hide_gridlines(2)
        NC = 4
        ws.set_column(0, 2, 24)
        ws.set_column(3, 3, 18)

        rev   = sum(n(t.get('cFreight'))  for t in trips)
        vc    = sum(n(t.get('vFreight'))  for t in trips)
        mu    = sum(n(t.get('munshiyana')) for t in trips)
        ls    = sum(n(t.get('localShift')) for t in trips)
        halt  = sum(n(t.get('haltingCharges')) for t in trips)
        gross = rev - vc - ls   # munshiyana REDUCES vendor cost (added back)
        sal   = sum(n(e.get('salary')) for e in staff)
        net   = gross - sal

        r = self._header(ws, 'PROFIT & LOSS STATEMENT', NC)
        r = self._kpis(ws, r, [
            ('Total Revenue (Rs)',   rev),
            ('Direct Costs (Rs)',    vc+ls-mu),
            ('Gross Profit (Rs)',    gross),
            ('Net Profit (Rs)',      net),
        ], NC)

        def pnl_row(lbl, val, a, mf):
            ws.merge_range(r, 0, r, 2, lbl, self.f_data_b[a])
            ws.write(r, 3, val, mf)
            ws.set_row(r, 16)

        r = self._section(ws, r, '📥  INCOME', NC)
        ws.merge_range(r, 0, r, 1, 'Description', self.f_col_h)
        ws.merge_range(r, 2, r, 2, '', self.f_col_h)
        ws.write(r, 3, 'Amount (Rs)', self.f_col_hr)
        ws.set_row(r, 18); r += 1

        pnl_row(f'Client Freight  ({len(trips)} trips)', rev, 0, self.f_money_n[0]); r+=1
        ws.merge_range(r,0,r,2,'TOTAL INCOME', self.f_tot_l); ws.write(r,3,rev,self.f_tot_g); ws.set_row(r,18); r+=1
        r = self._blank_row(ws, r, NC)

        r = self._section(ws, r, '📤  DIRECT COSTS', NC)
        ws.merge_range(r, 0, r, 1, 'Description', self.f_col_h); ws.merge_range(r,2,r,2,'',self.f_col_h); ws.write(r,3,'Amount (Rs)',self.f_col_hr); ws.set_row(r,18); r+=1
        pnl_row('Vendor / Broker Freight', vc, 0, self.f_money_r[0]); r+=1
        pnl_row('Munshiyana (deducted from vendor payment, adds to margin)', mu, 1, self.f_money_g[1]); r+=1
        pnl_row('Local & Shifting Charges', ls, 0, self.f_money_r[0]); r+=1
        pnl_row(f'Halting Charges (paid by vehicle owners — not PGT cost)', halt, 1,
                self.wb.add_format({'bold':True,'font_size':10,'font_color':'#B45309','bg_color':ROW_ALT,'align':'right','valign':'vcenter','indent':1,'num_format':'#,##0','border':1,'border_color':BORDER})); r+=1
        ws.merge_range(r,0,r,2,'TOTAL NET COSTS', self.f_tot_l); ws.write(r,3,vc+ls-mu,self.f_tot_r2); ws.set_row(r,18); r+=1
        net_sec = self.wb.add_format({'bold':True,'font_size':12,'font_color':GREEN,'bg_color':LIGHT2,'align':'left','valign':'vcenter','indent':1,'left':6,'left_color':GREEN,'bottom':6,'bottom_color':GREEN})
        ws.merge_range(r,0,r,2,'  GROSS PROFIT', net_sec); ws.write(r,3,gross,self.f_money_g[0]); ws.set_row(r,20); r+=1
        r = self._blank_row(ws, r, NC)

        r = self._section(ws, r, '📤  INDIRECT COSTS', NC)
        ws.merge_range(r, 0, r, 1, 'Description', self.f_col_h); ws.merge_range(r,2,r,2,'',self.f_col_h); ws.write(r,3,'Amount (Rs)',self.f_col_hr); ws.set_row(r,18); r+=1
        pnl_row(f'Staff Salaries  ({len(staff)} employees)', sal, 0, self.f_money_r[0]); r+=1
        ws.merge_range(r,0,r,2,'TOTAL INDIRECT COSTS', self.f_tot_l); ws.write(r,3,sal,self.f_tot_r2); ws.set_row(r,18); r+=1
        r = self._blank_row(ws, r, NC)

        # Net Profit big row
        f_net_lbl = self.wb.add_format({'bold':True,'font_size':15,'font_color':WHITE,'bg_color':NAVY2,'align':'left','valign':'vcenter','indent':1,'top':6,'top_color':AMBER})
        f_net_val = self.wb.add_format({'bold':True,'font_size':15,'font_color':AMBER2 if net>=0 else RED,'bg_color':NAVY2,'align':'right','valign':'vcenter','indent':1,'top':6,'top_color':AMBER,'num_format':'#,##0'})
        ws.merge_range(r,0,r,2,'  NET PROFIT', f_net_lbl); ws.write(r,3,net,f_net_val); ws.set_row(r,26); r+=1
        f_pct = self.wb.add_format({'bold':True,'font_size':11,'font_color':AMBER,'bg_color':NAVY2,'align':'right','valign':'vcenter','indent':1})
        ws.merge_range(r,0,r,2,'', self.wb.add_format({'bg_color':NAVY2}))
        ws.write(r, 3, f'Net Margin: {net/rev*100:.2f}%' if rev else 'Net Margin: 0%', f_pct); ws.set_row(r,18); r+=1

        r = self._footer(ws, r, NC)
        ws.set_zoom(90)

    def generate(self):
        self.sheet_summary()
        self.sheet_logbook()
        self.sheet_clients()
        self.sheet_vendors()
        self.sheet_fleet()
        self.sheet_staff()
        self.sheet_expenses()
        self.sheet_pnl()
        self.wb.close()
        return self.output.getvalue()


if __name__ == '__main__':
    raw = sys.stdin.read()
    data = json.loads(raw)
    report = PGTExcelReport(data)
    xlsx_bytes = report.generate()
    sys.stdout.buffer.write(xlsx_bytes)
