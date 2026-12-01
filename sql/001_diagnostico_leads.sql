-- Migração 001: Tabela de leads do diagnóstico TECX
-- Executar MANUALMENTE no SQL Editor do Supabase (staging primeiro, depois prod)
-- Data: 2026-11-30

create table if not exists public.diagnostico_leads (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  nome            text not null,
  whatsapp        text not null,
  email           text,
  empresa         text,
  equipe          text,
  nicho           text,
  perda_estimada  text,
  leads_mes       int,
  ticket_medio    int,
  fonte           text default 'diagnostico-tecx'
);

-- Índices úteis para busca
create index if not exists idx_diagnostico_leads_created_at on public.diagnostico_leads (created_at desc);
create index if not exists idx_diagnostico_leads_whatsapp   on public.diagnostico_leads (whatsapp);
create index if not exists idx_diagnostico_leads_nicho      on public.diagnostico_leads (nicho);

-- RLS obrigatório (acesso somente via service_role no servidor)
alter table public.diagnostico_leads enable row level security;

-- Bloqueia acesso anônimo e de usuários autenticados pelo client
-- A Edge Function usa service_role key que bypassa RLS automaticamente
create policy "sem acesso publico" on public.diagnostico_leads
  for all using (false);

-- Comentários para documentação
comment on table public.diagnostico_leads is 'Leads capturados via formulário de diagnóstico em diagnostico.tecxsystems.com';
comment on column public.diagnostico_leads.fonte is 'Sempre diagnostico-tecx para esta tabela';
comment on column public.diagnostico_leads.perda_estimada is 'Valor formatado ex: R$ 42.300';
