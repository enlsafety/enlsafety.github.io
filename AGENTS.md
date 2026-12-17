# E&L integrated system UI requirements

- Preserve user-approved artwork, shapes, materials and colors when fixing resolution or rendering. Do not replace illustrations with a new drawing style or vectors unless the user requests that change.
- Decorative illustrations inserted into the safety management system must use a genuine transparent background with clean edges. Do not carry rectangular screenshot backgrounds into the UI. Keep deliberate full-scene banners separate from cutout icons.
- Preserve original assets non-destructively. Inspect the actual source resolution and alpha before changing assets. Distinguish source resolution from screen rendering resolution; do not claim extra image detail from simple interpolation.
- Check resting and hovered rendering, high-density buffers, mobile layout and role-specific entry controls. Keep incident workflows, permissions and production records unchanged during visual work.
- All marks adjacent to “이앤엘 안전보건관리 통합시스템” must use the approved sky-blue gradient app icon with large white E&L letters outlined in navy (r53 master: `assets/enl-app-icon-r53.png`) (`pwa-icon-512.png`, with its current asset cache key). Reuse the `.enl-system-mark` image in login, integrated-home and module/system headers; never substitute the retired golf shield, a medical-cross shield, text-only tile or newly drawn logo. Keep the separate E&L corporate wordmark unchanged.

## Safety document management
- For every current or future menu in 안전보건 서류관리, use 01. 안전보건조직 as the UI reference. Use window.enlDocumentWorkspace from document-photo-viewer.js and organization.css for the folder rail, mobile controls, site grid, status colors, document cards, progress marks and back navigation. Extend the shared component for changes instead of forking a layout.
- For staged documents use the org-chart-view header, detail and workflow areas and enlDocumentEvidence.sequence/guide. Keep the module's own authorized actions, site scope, data, review rules, and print format. Do not enable unfinished modules or add artificial approval steps. Test field and safety roles, read-only access, mobile and desktop, including print and upload where supported.
