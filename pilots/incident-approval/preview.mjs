import '../../executive-approval-v482.js';

const policy = globalThis.ENLExecutiveApproval;
const dateInSeoul = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

// Internal dry run. Re-read the event and current decision state in one snapshot.
// Only presentation fields leave the database. Never return an incident payload.
export async function previewApproval(db, eventId) {
  const { rows: [row] } = await db.query(`
    select e.data, e.user_id, e.incident_id, h.name, s.site_name,
           i.payload -> 'executiveApproval' as approval,
           i.payload #>> '{officialRecord,safetyActionApproval,name}' as requester
    from public.enl_push_events e
    join public.enl_incident_active i on i.incident_id = e.incident_id and i.site_id = e.site_id
    join public.enl_site_master s on s.site_id = i.site_id
    join public.enl_hq_users h on h.user_id = e.user_id and h.active and h.role = 'executive'
    where e.id = $1 and e.kind = 'executive_approval_requested'
      and i.payload ->> 'status' = 'approved'
      and i.payload #>> '{corrective,status}' = 'approved'
      and i.payload #>> '{bulkInvalidation,active}' is distinct from 'true'
      and i.payload #>> '{officialRecord,safetyActionApproval,id}' = i.payload #>> '{executiveApproval,requestedBy}'
  `, [eventId]);

  if (!row) return null;
  const { approval, data: event } = row;
  const { stage } = policy.describe(approval);
  if (!Number.isSafeInteger(event?.approvalRound) || event.approvalRound < 1 ||
      event.approvalRound !== approval?.round || event.approvalStage !== stage ||
      !policy.canDecide(approval, row.user_id)) return null;

  // For incident approval, 실시일 means the date of the approval request in Korea.
  const requested = stage === 'president' ? approval.finalRequestedAt : approval.requestedAt;
  const when = Date.parse(requested);
  if (!Number.isFinite(when) || !row.name?.trim() || !row.site_name?.trim() || !row.requester?.trim()) return null;

  return {
    template: 'SOLAPI_TEMPLATE_SIGN',
    variables: {
      '#{성명}': row.name,
      '#{사업장명}': row.site_name,
      '#{서명대상}': stage === 'president' ? '사고보고서 최종결재' : '사고보고서 경영진 결재',
      '#{실시일}': dateInSeoul.format(when),
      '#{요청자}': row.requester,
    },
    // Internal routing context only. This is neither an issued token nor a send payload.
    target: { incidentId: row.incident_id, userId: row.user_id, round: event.approvalRound, stage },
  };
}
