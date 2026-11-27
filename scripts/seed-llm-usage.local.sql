-- LOCAL ONLY. Synthetic llm_usage data for checking the admin AI usage page (#37).
-- Never run against a shared or production database: it inserts fake auth.users.
-- Usage (local Supabase from `supabase db start`):
--   docker exec -i supabase_db_aura psql -U postgres -d postgres < apps/admin/scripts/seed-llm-usage.local.sql
-- Synthetic data only. Three users: two customers and one internal tester.
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_anonymous)
values
 ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','asha@example.com', now()-interval '40 days', now(), '{"provider":"email"}','{}', false),
 ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ben@example.com', now()-interval '20 days', now(), '{"provider":"google"}','{}', false),
 ('33333333-3333-3333-3333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','tester@aura.internal', now()-interval '60 days', now(), '{"provider":"email"}','{}', false)
on conflict do nothing;
update public.profiles set name = 'Asha Rao' where user_id = '11111111-1111-1111-1111-111111111111';
update public.profiles set name = 'Ben Ito' where user_id = '22222222-2222-2222-2222-222222222222';
insert into public.internal_accounts (user_id, note) values ('33333333-3333-3333-3333-333333333333','QA tester') on conflict do nothing;
-- Activity: sessions refreshed recently so all three count as active.
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at)
select gen_random_uuid(), u, now()-interval '10 days', now()-interval '2 hours', (now()-interval '2 hours')::timestamp
from unnest(array['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333']::uuid[]) u;

-- A generation job to link a call to.
insert into public.generation_jobs (id, user_id, artifact, status, created_at)
values ('aaaaaaaa-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','daily','succeeded', now()-interval '1 hour')
on conflict do nothing;

-- 30 days of calls.
insert into public.llm_usage (user_id, job_id, artifact, tier, provider, model, response_model, reasoning_effort, prompt_version,
  input_tokens, cached_input_tokens, cache_write_tokens, output_tokens, reasoning_tokens, cost_usd, latency_ms, status, error_code, created_at)
select
  (array['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333',null]::uuid[])[1 + (g % 4)],
  null,
  a.artifact, a.tier, 'openai',
  case when d > 10 then a.old_model else a.model end,
  case when d > 10 then a.old_model else a.model || '-2026-10-01' end,
  case when d > 10 then null else a.effort end,
  'v3',
  a.inp, (a.inp * 0.4)::int, 0, a.outp, case when a.tier = 'flagship' and d <= 10 then 180 else 0 end,
  a.cost, a.lat + (g * 37 % 900), 'ok', null,
  now() - make_interval(days => d, hours => g % 20)
from generate_series(0, 29) d
cross join generate_series(1, 4) g
cross join (values
  ('daily','mid','gpt-6.1-terra','gpt-4.1-mini','none', 2100, 420, 0.00092, 2400),
  ('letter','flagship','gpt-6.2-sol','gpt-4.1','low', 3800, 900, 0.0105, 9000),
  ('affirmation_daily','mini','gpt-6-luna','gpt-4.1-mini','none', 900, 60, 0.00007, 900),
  ('crisis_check','mini','gpt-6-luna','gpt-4.1-mini','none', 300, 1, 0.00002, 800),
  ('winback','mini','gpt-6-luna','gpt-4.1-mini','none', 700, 90, 0.00008, 1100)
) a(artifact, tier, model, old_model, effort, inp, outp, cost, lat)
where a.artifact <> 'letter' or g = 1;

-- Failures, an unpriced model, and a call linked to the job.
insert into public.llm_usage (user_id, artifact, tier, provider, model, input_tokens, output_tokens, cost_usd, latency_ms, status, error_code, created_at)
values
 ('11111111-1111-1111-1111-111111111111','daily','mid','openai','gpt-6.1-terra',0,0,0,30000,'error','timeout', now()-interval '3 hours'),
 ('22222222-2222-2222-2222-222222222222','letter','flagship','openai','gpt-6.2-sol',0,0,0,420,'error','http_429', now()-interval '1 day'),
 ('22222222-2222-2222-2222-222222222222','letter','flagship','openai','gpt-6.2-sol',0,0,0,380,'error','http_429', now()-interval '2 days'),
 (null,'affirmation_guided','mini','openai','gpt-6-luna',0,0,0,210,'error','http_400', now()-interval '4 days'),
 ('11111111-1111-1111-1111-111111111111','refine','mid','openai','gpt-6.3-nova',1500,300,null,2000,'ok',null, now()-interval '5 hours');
insert into public.llm_usage (user_id, job_id, artifact, tier, provider, model, response_model, reasoning_effort, input_tokens, cached_input_tokens, output_tokens, cost_usd, latency_ms, status, created_at)
values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001','daily','mid','openai','gpt-6.1-terra','gpt-6.1-terra-2026-10-01','none',2100,1680,410,0.00061,2310,'ok', now()-interval '1 hour');
select count(*) as rows, round(sum(cost_usd)::numeric, 4) as cost from public.llm_usage;
