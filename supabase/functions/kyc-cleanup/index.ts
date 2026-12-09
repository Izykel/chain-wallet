// Deletes identity documents 5 days after their verification request was reviewed, and uploads that
// were never attached to a request after 5 days. Run hourly by pg_cron (migration …13_kyc_documents).
//
// No caller secret: it takes no input and only removes files that are already due, so calling it
// early or often changes nothing. Files must go through the Storage API (SQL deletes are blocked),
// hence the service role here.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'kyc-documents';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const { data, error } = await admin.rpc('kyc_files_to_delete', { p_limit: 500 });
  if (error) return json({ error: error.message }, 500);
  const paths = ((data ?? []) as { path: string }[]).map((r) => r.path);
  if (!paths.length) return json({ removed: 0, requests: 0 });

  const { data: removed, error: rmError } = await admin.storage.from(BUCKET).remove(paths);
  if (rmError) return json({ error: rmError.message }, 500);

  // Only paths whose file is really gone are cleared, so a failed removal is retried next hour.
  const { data: requests, error: markError } = await admin.rpc('kyc_mark_files_deleted', { p_paths: paths });
  if (markError) return json({ error: markError.message }, 500);

  return json({ removed: removed?.length ?? 0, requests });
});
