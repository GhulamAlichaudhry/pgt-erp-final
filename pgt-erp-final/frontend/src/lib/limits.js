// Limited users: an account that sees only the pages it was given, and only part of them.
// The server, the Users form and the pages all use this file, so what a limited user is
// shown and what the server lets them do can never disagree.
//
// A limited user has `limits`:
//   { expenses: { heads: [...] } }      Cash Flow: adds and sees entries under these heads only
//   { trips: { provinces: [...] } }     Trips: adds and sees trips of these provinces only
// One or both. They add only: they never edit, delete, change a status or see any other page.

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
  if (heads.length) out.expenses = { heads: LIMITED_HEADS.filter(h => heads.includes(h)) };
  if (provinces.length) out.trips = { provinces: PROVINCES.filter(p => provinces.includes(p)) };
  return Object.keys(out).length ? out : null;
}

/** A limited user's limits, read safely from the user record. */
export const limitsOf = user => (isLimited(user) ? cleanLimits(user.limits) : null);

/** Pages of the app a limited user sees, in the order of the menu. */
export function limitedPages(limits) {
  const pages = [];
  if (limits?.trips) pages.push('trips');
  if (limits?.expenses) pages.push('expenses');
  return pages;
}

/** One line for the Users list, like "Cash Flow: 11 heads · Trips: Punjab". */
export function limitsSummary(limits) {
  if (!limits) return 'Nothing given yet';
  const parts = [];
  if (limits.expenses) parts.push(`Cash Flow: ${limits.expenses.heads.length === 1 ? limits.expenses.heads[0] : limits.expenses.heads.length + ' heads'}`);
  if (limits.trips) parts.push(`Trips: ${limits.trips.provinces.join(', ')}`);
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

/** Whether a limited user with these limits may make this call. */
export function limitedMayCall(method, path, limits) {
  const p = String(path || '').replace(/\/+$/, '') || '/';
  const rules = [...ALWAYS, ...(limits?.expenses ? FOR_EXPENSES : []), ...(limits?.trips ? FOR_TRIPS : [])];
  return rules.some(([m, re]) => m === method && re.test(p));
}

export const mayUseHead = (limits, head) => !!limits?.expenses?.heads.includes(head);
export const mayUseProvince = (limits, province) => !!limits?.trips?.provinces.includes(province || 'Punjab');
