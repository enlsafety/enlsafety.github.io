# Shared schedule r200

The sidebar Schedule entry opens a three-week calendar, month calendar or list. Home today reads the same private event records in Asia/Seoul. Safety administrators create, edit, archive, drag dates, atomically swap dates/times and undo the last move. Existing site-scoped and HQ read permissions are retained. Pointer grips allow touch dragging without disabling normal scrolling; the date editor is also a keyboard/touch alternative.

Contact and travel details use an additive event_details column. Existing editors preserve that column. Moves lock both rows in a stable order, check every revision before updating, preserve durations and record audit snapshots. Failed or conflicting operations never update one half of a swap. Archives retain original records. No account, incident or approval behavior changes.

Printing uses a separate A4 landscape document with expanding content. HTML export uses a blank version of the supplied editable schedule, injects only authorized currently displayed events and preserves its edit, drag, undo, font and print controls. Export edits remain local to the downloaded file. Real visits and contact details are not published in Git or static assets.

Deploy the additive migration, then replace only platform-api.ts in the current production Edge bundle, preserving its other deployed dependencies and custom authentication. Publish r200 static assets and service worker together. Prior frontend and backend clients remain compatible with the added column.

Validation: isolated actual Edge/PostgreSQL tests cover site scope, roles, date range validation, swap atomicity, duration, conflicts, undo, same-source today, older editors and archive audits. DOM tests cover edit, views, read-only controls and export behavior. Existing integrated-home, sidebar and cache checks pass. Browser QA uses fictional records and blocks external API requests; native iPhone Safari/PWA hardware is not available.

Managed Chromium additionally verified actual mouse drag and undo, the home card after saving, and a 390px iframe viewport (375px client width, 375px scroll width). The mobile editor had no horizontal overflow. Native touch hardware was not tested.
