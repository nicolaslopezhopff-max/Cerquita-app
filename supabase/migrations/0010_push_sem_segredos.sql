-- Push sem segredos em variáveis de ambiente:
-- o admin gera as chaves no próprio navegador (painel de admin) e elas ficam só no banco (config_privada).
-- Cada envio vira um "trabalho" com id aleatório; o banco manda só o id para o app (/api/push),
-- e o app busca o conteúdo uma única vez com pegar_push(id). Sem DROP nem DELETE.

create table if not exists push_fila (
  id uuid primary key default gen_random_uuid(),
  conteudo jsonb not null,
  pego_em timestamptz,
  created_at timestamptz not null default now()
);
alter table push_fila enable row level security; -- sem políticas: só funções do banco

-- Admin guarda as chaves geradas no navegador (não troca chaves já existentes sem querer)
create or replace function public.admin_configurar_push(p_publica text, p_privada text, p_url text, p_trocar boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  if p_publica !~ '^[A-Za-z0-9_-]{80,100}$' or p_privada !~ '^[A-Za-z0-9_-]{40,50}$' then raise exception 'Chaves inválidas'; end if;
  if p_url !~ '^https://[^/]+/api/push$' then raise exception 'Endereço inválido'; end if;
  if exists (select 1 from config_privada where chave = 'push' and valor ? 'publica') and not p_trocar then
    raise exception 'As notificações já estão configuradas';
  end if;
  insert into config_privada (chave, valor)
  values ('push', jsonb_build_object('publica', p_publica, 'privada', p_privada, 'url', p_url))
  on conflict (chave) do update set valor = excluded.valor;
  -- Chaves novas invalidam as inscrições antigas
  if p_trocar then update push_subscriptions set ativa = false; end if;
end $$;

-- Estado para o admin (sem revelar a chave privada)
create or replace function public.admin_estado_push() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  return jsonb_build_object(
    'configurado', exists (select 1 from config_privada where chave = 'push' and valor ? 'publica'),
    'url', (select valor->>'url' from config_privada where chave = 'push'),
    'aparelhos', (select count(*) from push_subscriptions where ativa),
    'envios_24h', (select count(*) from push_fila where created_at > now() - interval '24 hours'),
    'entregues_24h', (select count(*) from push_fila where created_at > now() - interval '24 hours' and pego_em is not null)
  );
end $$;

-- Chave pública (os celulares precisam dela para se inscrever)
create or replace function public.chave_push_publica() returns text
language sql stable security definer set search_path = public as $$
  select valor->>'publica' from config_privada where chave = 'push'
$$;

-- Cria o trabalho de envio e avisa o app pelo pg_net (só sai depois do commit)
create or replace function public.enviar_push(p_usuario uuid, p_titulo text, p_corpo text, p_link text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare subs jsonb; cfg jsonb; trabalho uuid;
begin
  select valor into cfg from config_privada where chave = 'push';
  if cfg is null or coalesce(cfg->>'url', '') = '' or not cfg ? 'privada' then return; end if;
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', chaves)) into subs
    from push_subscriptions where usuario_id = p_usuario and ativa;
  if subs is null then return; end if;
  insert into push_fila (conteudo) values (jsonb_build_object('subs', subs, 'titulo', p_titulo, 'corpo', p_corpo, 'link', p_link))
  returning id into trabalho;
  perform net.http_post(
    url := cfg->>'url',
    body := jsonb_build_object('trabalho', trabalho),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 8000
  );
exception when others then
  null; -- aviso nunca pode travar uma reserva
end $$;

-- O app pega o trabalho uma única vez (vale por 5 minutos) junto com as chaves para assinar o envio
create or replace function public.pegar_push(p_trabalho uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f push_fila; cfg jsonb;
begin
  update push_fila set pego_em = now()
   where id = p_trabalho and pego_em is null and created_at > now() - interval '5 minutes'
  returning * into f;
  if f.id is null then return null; end if;
  select valor into cfg from config_privada where chave = 'push';
  return f.conteudo || jsonb_build_object('publica', cfg->>'publica', 'privada', cfg->>'privada');
end $$;

-- O app desativa um aparelho que o navegador descartou: só se o aparelho fazia parte de um envio recente
create or replace function public.remover_push(p_endpoint text, p_segredo text) returns void
language plpgsql security definer set search_path = public as $$
declare trabalho uuid;
begin
  begin trabalho := p_segredo::uuid; exception when others then raise exception 'Sem permissão'; end;
  if not exists (
    select 1 from push_fila f, jsonb_array_elements(f.conteudo->'subs') s
     where f.id = trabalho and f.created_at > now() - interval '15 minutes' and s->>'endpoint' = p_endpoint
  ) then raise exception 'Sem permissão'; end if;
  update push_subscriptions set ativa = false where endpoint = p_endpoint;
end $$;

-- Admin: chaves novas significam inscrições a refazer; o resumo mostra quantos aparelhos estão ativos
revoke execute on function public.admin_configurar_push(text, text, text, boolean), public.admin_estado_push() from public, anon;
grant execute on function public.admin_configurar_push(text, text, text, boolean), public.admin_estado_push() to authenticated;
grant execute on function public.chave_push_publica(), public.pegar_push(uuid), public.remover_push(text, text) to anon, authenticated;
revoke execute on function public.enviar_push(uuid, text, text, text) from public, anon, authenticated;
