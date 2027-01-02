// Line icons for the sidebar, drawn in currentColor on a 24px grid.
const PATHS = {
  dashboard: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  trips: 'M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3',
  field: 'M7 3h10v18H7zM11 18h2',
  truck: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M8.5 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0M19.5 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  clients: 'M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.8 3.5 5.4',
  vendors: 'M4 21V9l8-5 8 5v12zM9 21v-7h6v7',
  adminfunds: 'M4 5h16v14H4zM7 9h10M7 13h4M7 16h7',
  receipts: 'M4 6h16v12H4zM12 8v8M9 11l3 3 3-3',
  expenses: 'M3 6h18v12H3zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M6.5 12h.01M17.5 12h.01',
  staff: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0M5 20.5c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5',
  assets: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  reports: 'M4 4v16h16M8 16v-4M12.5 16V8M17 16v-6',
  fbr: 'M5 3h14v18l-2.3-1.5L14.3 21 12 19.5 9.7 21l-2.4-1.5L5 21zM9 8h6M9 12h6',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
};

export default function NavIcon({ id }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={PATHS[id] || PATHS.reports} />
    </svg>
  );
}
