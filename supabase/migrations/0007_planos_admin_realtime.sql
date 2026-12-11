-- Planos, cobranças mensais, painel de admin e tempo real

-- Durante o período de teste não se cobra nada (nem Flex nem Pro)
create or replace function public.cobrar_cliente_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'concluida' and old.status <> 'concluida'
     and exists (select 1 from profissionais where id = new.profissional_id and plano = 'flex' and teste_ate < current_date) then
    insert into cobrancas (profissional_id, tipo, valor, vizinho_id, referencia)
    values (new.profissional_id, 'flex_cliente_novo', 10, new.vizinho_id, 'Reserva ' || new.id)
    on conflict (profissional_id, vizinho_id, tipo) do nothing;
  end if;
  return new;
end $$;

create or replace function public.atualizar_encomenda(p_id uuid, p_status status_encomenda, p_preco numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare e encomendas;
begin
  select * into e from encomendas where id = p_id;
  if e.id is null then raise exception 'Encomenda não encontrada'; end if;
  if auth.uid() = e.profissional_id and (
       (e.status = 'solicitada' and p_status in ('aceita', 'recusada'))
    or (e.status = 'aceita' and p_status in ('entregue', 'cancelada'))) then
    update encomendas set status = p_status, preco = coalesce(p_preco, preco) where id = p_id;
  elsif auth.uid() = e.vizinho_id and e.status in ('solicitada', 'aceita') and p_status = 'cancelada' then
    update encomendas set status = p_status where id = p_id;
  else
    raise exception 'Mudança não permitida';
  end if;
  if p_status = 'entregue' and exists (select 1 from profissionais where id = e.profissional_id and plano = 'flex' and teste_ate < current_date) then
    insert into cobrancas (profissional_id, tipo, valor, vizinho_id, referencia)
    values (e.profissional_id, 'flex_cliente_novo', 10, e.vizinho_id, 'Encomenda ' || e.id)
    on conflict (profissional_id, vizinho_id, tipo) do nothing;
  end if;
end $$;

-- Mensalidade Pro: uma cobrança por mês, só depois do teste
create or replace function public.gerar_mensalidades() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into cobrancas (profissional_id, tipo, valor, referencia)
  select p.id, 'pro_mensal', 29, to_char(current_date, 'YYYY-MM')
    from profissionais p
   where p.plano = 'pro' and p.teste_ate < current_date and not p.oculto
     and not exists (select 1 from cobrancas c where c.profissional_id = p.id and c.tipo = 'pro_mensal'
                     and c.referencia = to_char(current_date, 'YYYY-MM'));
  get diagnostics n = row_count;
  return n;
end $$;

-- O profissional escolhe Flex ou Pro
create or replace function public.escolher_plano(p_plano plano_prof) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_plano not in ('flex', 'pro') then raise exception 'Plano inválido'; end if;
  update profissionais set plano = p_plano where id = auth.uid();
  if not found then raise exception 'Perfil profissional não encontrado'; end if;
  perform gerar_mensalidades();
end $$;

-- Avaliações públicas com o primeiro nome de quem avaliou
create or replace function public.avaliacoes_do_profissional(p_prof uuid)
returns table (nota int, comentario text, created_at timestamptz, autor text)
language sql stable security definer set search_path = public as $$
  select a.nota, a.comentario, a.created_at, split_part(p.nome, ' ', 1)
    from avaliacoes a join profiles p on p.id = a.vizinho_id
   where a.profissional_id = p_prof
   order by a.created_at desc
   limit 50
$$;

-- Resumo para o painel de admin
create or replace function public.admin_resumo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  return jsonb_build_object(
    'vizinhos', (select count(*) from profiles where tipo = 'vizinho'),
    'profissionais', (select count(*) from profissionais),
    'profissionais_ocultos', (select count(*) from profissionais where oculto),
    'em_teste', (select count(*) from profissionais where teste_ate >= current_date),
    'plano_flex', (select count(*) from profissionais where plano = 'flex'),
    'plano_pro', (select count(*) from profissionais where plano = 'pro'),
    'reservas_total', (select count(*) from reservas),
    'reservas_proximas', (select count(*) from reservas where status in ('pendente', 'confirmada') and inicio > now()),
    'reservas_concluidas', (select count(*) from reservas where status = 'concluida'),
    'reservas_canceladas', (select count(*) from reservas where status = 'cancelada'),
    'encomendas_total', (select count(*) from encomendas),
    'mensagens_total', (select count(*) from mensagens),
    'avaliacoes_total', (select count(*) from avaliacoes),
    'nota_media', (select round(avg(nota)::numeric, 2) from avaliacoes),
    'penalizacoes', (select count(*) from penalizacoes),
    'cobrancas_pendentes', (select coalesce(sum(valor), 0) from cobrancas where not pago),
    'cobrancas_pagas', (select coalesce(sum(valor), 0) from cobrancas where pago),
    'denuncias_abertas', (select count(*) from denuncias where not resolvida),
    'usuarios_sem_perfil', (select count(*) from auth.users u where not exists (select 1 from profiles p where p.id = u.id))
  );
end $$;

-- Admin vê o código do condomínio (já coberto pela política) e usa as funções abaixo
revoke execute on function public.gerar_mensalidades() from public, anon, authenticated;
revoke execute on function public.escolher_plano(plano_prof), public.avaliacoes_do_profissional(uuid), public.admin_resumo() from public, anon;
grant execute on function public.escolher_plano(plano_prof), public.avaliacoes_do_profissional(uuid), public.admin_resumo() to authenticated;

-- Mensalidades no dia 1 de cada mês, às 9h de Brasília
create extension if not exists pg_cron;
select cron.schedule('mensalidades-pro', '0 12 1 * *', $$select public.gerar_mensalidades()$$);

-- Chat e agenda em tempo real
alter publication supabase_realtime add table mensagens, reservas, encomendas;

-- O profissional também pode abrir conversa com um cliente seu (reserva ou encomenda)
create policy "conversas: profissional inicia com cliente" on conversas for insert to authenticated
  with check (profissional_id = auth.uid() and tem_relacao_com(vizinho_id));
