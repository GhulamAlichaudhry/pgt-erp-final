// Limited users: an account that sees only the pages it was given, and only part of them.
// The server, the Users form and the pages all use this file, so what a limited user is
// shown and what the server lets them do can never disagree.
//
// A limited user has `limits`:
//   { expenses: { heads: [...] } }      Cash Flow: adds and sees entries under these heads only
//   { trips: { provinces: [...] } }     Trips: adds and sees trips of these provinces only
//   { trips: { ..., edit: true } }      and may also edit those trips and change their status
//   { receipts: true }                  Receive Payments: records client receipts and sees own receipts only
//   { vendors: true }                   Vendors (Payable): sees vendors and what PGT owes them, adds vendors
//   { adminFunds:true, repairs:true? }  Exclusive funded administration, with assigned heads
// Trip vendor funds is a separate explicit grant requiring trips and vendors.
// Legacy grants never delete or make general payments.

import { OFFICE_EXPENSES } from './companyProfit.js';

export const LIMITED = 'Limited Entry';

export const PROVINCES = ['Punjab', 'Karachi', 'Sindh', 'KPK', 'Balochistan', 'AJK', 'Other'];

// Heads a limited user may be given. Money coming in, directors' drawings, salaries and
// vehicle installments are never among them: those stay with the accounts team.
export const LIMITED_HEAD_GROUPS = [
  { label: 'Office expenses', heads: OFFICE_EXPENSES },
  { label: 'Other heads', heads: ['Mehar Yasin Medical Camp', 'Home / Utility Bills', 'Charity / Zakat', 'Other'] },
];
export const LIMITED_HEADS = LIMITED_HEAD_GROUPS.flatMap(g => g.heads);

export const isLimited = user => user?.role === LIMITED;

const list = (v, allowed) => [...new Set((Array.isArray(v) ? v : []).map(x => String(x || '').trim()))]
  .filter(x => allowed.includes(x));

/** The limits as stored: only known heads and provinces, and no empty part. Null when nothing is given. */
export function cleanLimits(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const heads = list(r.expenses?.heads, LIMITED_HEADS);
  const provinces = list(r.trips?.provinces, PROVINCES);
  const out = {};
  // Funded administrative access is intentionally exclusive: no untracked cash entries,
  // client receipts, trip finance or vendor pages can bypass allocated balances.
  if (r.adminFunds === true && heads.length) return { expenses:{ heads:LIMITED_HEADS.filter(h=>heads.includes(h)) }, adminFunds:true, ...(r.repairs===true?{repairs:true}:{}) };
  if (heads.length) out.expenses = { heads: LIMITED_HEADS.filter(h => heads.includes(h)) };
  if (provinces.length) {
    out.trips = { provinces: PROVINCES.filter(p => provinces.includes(p)) };
    if (r.trips.edit === true) out.trips.edit = true;
  }
  if (r.vendors === true) out.vendors = true;
  if (r.vendorFunds === true && provinces.length && r.vendors === true) out.vendorFunds = true;
  if (r.receipts === true) out.receipts = true;
  return Object.keys(out).length ? out : null;
}

/** A limited user's limits, read safely from the user record. */
export const limitsOf = user => (isLimited(user) ? cleanLimits(user.limits) : null);

/** Pages of the app a limited user sees, in the order of the menu. */
export function limitedPages(limits) {
  if (limits?.adminFunds) return ['adminfunds'];
  const pages = [];
  if (limits?.trips) pages.push('trips');
  if (limits?.vendors) pages.push('vendors');
  if (limits?.expenses) pages.push('expenses');
  if (limits?.receipts) pages.push('receipts');
  return pages;
}

/** One line for the Users list, like "Cash Flow: 11 heads · Trips: Punjab". */
export function limitsSummary(limits) {
  if (!limits) return 'Nothing given yet';
  if (limits.adminFunds) return `Administrative Funds: ${limits.expenses?.heads?.length||0} heads${limits.repairs?' + Repairs':''}`;
  const parts = [];
  if (limits.expenses) parts.push(`Cash Flow: ${limits.expenses.heads.length === 1 ? limits.expenses.heads[0] : limits.expenses.heads.length + ' heads'}`);
  if (limits.trips) parts.push(`Trips: ${limits.trips.provinces.join(', ')}${limits.trips.edit ? ' (can edit)' : ''}`);
  if (limits.vendors) parts.push('Vendors');
  if (limits.vendorFunds) parts.push('Trip vendor funds');
  if (limits.receipts) parts.push('Receive Payments');
  return parts.join(' · ');
}

// Every address a limited user may call. Anything not here is refused, so a page added
// later stays closed to them until someone decides otherwise.
const ALWAYS = [
  ['GET', /^\/v1\/auth\/me$/],
  ['PUT', /^\/v1\/auth\/change-password$/],
];
const FOR_EXPENSES = [
  ['GET', /^\/v1\/expenses$/],
  ['POST', /^\/v1\/expenses$/],
  ['GET', /^\/v1\/payments\/banks$/],
];
const FOR_TRIPS = [
  ['GET', /^\/v1\/trips$/],
  ['POST', /^\/v1\/trips$/],
  ['GET', /^\/v1\/trips\/\d+$/],
  ['GET', /^\/v1\/trips\/\d+\/documents$/],
  ['POST', /^\/v1\/trips\/\d+\/documents$/],
  ['GET', /^\/v1\/trips\/documents\/\d+$/],
  ['GET', /^\/v1\/clients$/],
  ['GET', /^\/v1\/vendors$/],
  ['GET', /^\/v1\/fleet$/],
  ['GET', /^\/v1\/staff\/options$/],
];

// Editing a trip of their provinces and changing its status. Deleting stays closed.
const FOR_TRIP_EDIT = [
  ['PUT', /^\/v1\/trips\/\d+$/],
  ['PATCH', /^\/v1\/trips\/\d+\/status$/],
];
// The Vendors page: the list with balances, a vendor's statement, and adding a vendor.
// Paying, editing or deleting a vendor stays with the accounts team.
const FOR_VENDORS = [
  ['GET', /^\/v1\/vendors$/],
  ['GET', /^\/v1\/vendors\/\d+$/],
  ['GET', /^\/v1\/vendors\/\d+\/(statement|ledger)$/],
  ['POST', /^\/v1\/vendors$/],
  ['GET', /^\/v1\/payments$/],
  ['GET', /^\/v1\/payments\/banks$/],
  ['GET', /^\/v1\/clients$/],
];

// Separate, narrowly scoped client receipts API. It never uses the general payment list.
const FOR_RECEIPTS = [
  ['GET', /^\/v1\/payments\/receipt-clients$/],
  ['GET', /^\/v1\/payments\/receipts$/],
  ['POST', /^\/v1\/payments\/receipts$/],
  ['GET', /^\/v1\/payments\/banks$/],
];

/** Whether a limited user with these limits may make this call. */
export function limitedMayCall(method, path, limits) {
  const p = String(path || '').replace(/\/+$/, '') || '/';
  if (limits?.adminFunds) return [...ALWAYS,
    ['GET', /^\/v1\/admin-funds$/],
    ['POST', /^\/v1\/admin-funds\/entries$/],
    ['GET', /^\/v1\/admin-funds\/history$/],
    ['POST', /^\/v1\/admin-funds\/history\/corrections$/],
  ].some(([m,re])=>m===method&&re.test(p));
  const rules = [
    ...ALWAYS,
    ...(limits?.expenses ? FOR_EXPENSES : []),
    ...(limits?.trips ? FOR_TRIPS : []),
    ...(limits?.trips?.edit ? FOR_TRIP_EDIT : []),
    ...(limits?.vendors ? FOR_VENDORS : []),
    ...(limits?.vendorFunds ? [['GET', /^\/v1\/vendor-funds$/], ['GET', /^\/v1\/vendor-funds\/trips\/\d+$/], ['POST', /^\/v1\/vendor-funds\/entries$/]] : []),
    ...(limits?.receipts ? FOR_RECEIPTS : []),
  ];
  return rules.some(([m, re]) => m === method && re.test(p));
}

export const mayUseHead = (limits, head) => !!limits?.expenses?.heads.includes(head);
export const mayEditTrips = limits => !!limits?.trips?.edit;
export const mayUseProvince = (limits, province) => !!limits?.trips?.provinces.includes(province || 'Punjab');
