-- Run once when the landings' own /leads/ panels are switched off (after the owner's OK).
-- Until then Limor may still change a lead's status or note in the old panel; those edits live
-- only in the landing table. This carries the newer edits over to the hub, lead by lead, and
-- never overwrites an edit made later in the hub.
--
--   wrangler d1 execute lp-preview-j5v1-db --remote --file scripts/israelevitz-status-sync.sql

UPDATE hub_leads
SET status     = (SELECT CASE WHEN l.status IN ('new', 'talked', 'closed') THEN l.status ELSE hub_leads.status END
                  FROM leads l WHERE l.id = hub_leads.ext_id),
    note       = (SELECT l.note FROM leads l WHERE l.id = hub_leads.ext_id),
    updated_at = (SELECT l.updated_at FROM leads l WHERE l.id = hub_leads.ext_id)
WHERE client_id = 'israelevitz'
  AND EXISTS (
    SELECT 1 FROM leads l
    WHERE l.id = hub_leads.ext_id
      AND l.updated_at IS NOT NULL
      AND (hub_leads.updated_at IS NULL OR l.updated_at > hub_leads.updated_at)
  );
