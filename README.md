# Management System — Single `index.html` Entry

Open `index.html` in a browser to run the single-page application. The app stores data in `localStorage` and requires no server.

Features included in this scaffold:
- Single entry point: `index.html` (launch here)
- Inventory with separate items, stock entry/exit, low-stock alerts
- Movement history per item (opens in new window)
- Dashboard with stock snapshot and revenue chart
- Daily history grouping and simple filter by date
- Report generation and PDF export (captures chart and stocks)
- Midnight date check to preserve day isolation

How to run:
1. Double-click `index.html` or open it in your browser.
2. Navigate with the top bar to Inventory / Dashboard / Daily / Reports.
3. Add items, perform Entry/Exit in Inventory. Movements update immediately.
4. Use "Export PDF" in Reports to download a report with embedded chart.

Notes & next steps:
- This is a fully client-side reference implementation. For multi-user or persistent server storage, integrate with an API and a database.
- UX polish applied: navigation highlights active section, loading overlay during operations, responsive tweaks, improved category grouping for Daily History, and PDF export disabled during generation.

Quick verification steps:
1. Open `index.html` in a browser.
2. Click Inventory, add an item, perform Entry/Exit and open History. Movements should appear immediately and show correct item name.
3. Switch to Dashboard and confirm cards and chart update.
4. Open Daily History and change the date to see grouped categories.
5. Generate a report and click Export PDF — a PDF should download with the embedded chart and stock list.

If you'd like, I can now:
- Hook this client to a server API for persistent storage and multi-user support.
- Improve PDF layout and include charts per-category.
- Add unit/integration tests and CI steps.
