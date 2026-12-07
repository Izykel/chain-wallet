-- Pin search_path on the remaining helpers (Supabase advisor 0011).
alter function private.fail(text) set search_path = '';
alter function private.ms(timestamptz) set search_path = '';
alter function private.fmt_usd(numeric) set search_path = '';
alter function private.fmt_num(numeric) set search_path = '';
alter function private.issue_card() set search_path = '';
alter function private.position_value(public.investments) set search_path = '';
alter function private.settings_json(public.settings) set search_path = '';
