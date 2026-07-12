# TODO — CSS Light Theme Migration

- [ ] 1. Update `styles.css` by converting **all hardcoded colors** to CSS variables (including `#fff`, `#e6e6e6`, dark table header backgrounds, input/select/modal colors, and status/entry/exit colors currently using `!important`).
- [ ] 2. Extend/define semantic CSS variables required by the UI (text, muted, border, table head/bg, input bg/border/text, modal title, success/danger/warning colors, shadows, glass borders).
- [ ] 3. Ensure Light Theme overrides are correct via `html[data-theme="light"]{...}` and keep Dark Theme appearance identical.
- [ ] 4. Migrate all inline style hardcoded dark colors in `index.html` to CSS classes/variables (no inline `color:#fff`, `background:#...`, `border:1px solid rgba(255,255,255,...)`).
- [ ] 5. If any remaining hardcoded colors exist in `select-skin.css`, migrate them to variables.
- [ ] 6. Manual verification checklist: switch Dark/Light and verify each page: Dashboard, Sales Entry, Inventory, Products, Employees, Reports, Daily History.
- [ ] 7. Manual verification checklist: ensure no mixed literals remain; confirm no invisible text/placeholders/table rows/buttons on Light theme.

