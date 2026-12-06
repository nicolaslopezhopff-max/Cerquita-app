-- Cerquita: funções auxiliares, regras de negócio e RLS

-- ===================== AUXILIARES =====================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_profissional() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profissionais where id = auth.uid())
$$;

-- O profissional tem relação (reserva, encomenda ou conversa) com este vizinho?
create or replace function public.tem_relacao_com(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from reservas where profissional_id = auth.uid() and vizinho_id = v)
      or exists (select 1 from encomendas where profissional_id = auth.uid() and vizinho_id = v)
      or exists (select 1 from conversas where profissional_id = auth.uid() and vizinho_id = v)
$$;

-- ===================== CADASTRO =====================
-- Vizinho: valida o código do recinto e cria o perfil
create or replace function public.registrar_vizinho(p_nome text, p_recinto uuid, p_codigo text, p_torre text, p_apto text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then raise exception 'Perfil já existe'; end if;
  if not exists (select 1 from recinto_codigos where recinto_id = p_recinto and upper(trim(codigo)) = upper(trim(p_codigo))) then
    raise exception 'Código do recinto inválido';
  end if;
  if coalesce(trim(p_torre), '') = '' or coalesce(trim(p_apto), '') = '' then
    raise exception 'Informe torre e apartamento';
  end if;
  insert into profiles (id, tipo, nome, recinto_id, torre, apto)
  values (auth.uid(), 'vizinho', trim(p_nome), p_recinto, trim(p_torre), trim(p_apto));
end $$;

-- Profissional: cadastro aberto com CPF/MEI e foto
create or replace function public.registrar_profissional(p_nome text, p_cpf_mei text, p_telefone text, p_categoria int, p_foto_url text, p_recintos uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare d text := regexp_replace(coalesce(p_cpf_mei, ''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then raise exception 'Perfil já existe'; end if;
  if length(d) not in (11, 14) then raise exception 'CPF (11 dígitos) ou CNPJ do MEI (14 dígitos) inválido'; end if;
  if coalesce(p_foto_url, '') = '' then raise exception 'A foto é obrigatória'; end if;
  insert into profiles (id, tipo, nome, foto_url) values (auth.uid(), 'profissional', trim(p_nome), p_foto_url);
  insert into profissionais (id, categoria_id) values (auth.uid(), p_categoria);
  insert into profissional_privado (id, cpf_mei, telefone) values (auth.uid(), d, p_telefone);
  insert into profissional_recintos (profissional_id, recinto_id)
    select auth.uid(), r from unnest(coalesce(p_recintos, '{}')) r;
end $$;

-- Horários ocupados de um profissional (sem revelar quem reservou)
create or replace function public.horarios_ocupados(p_prof uuid, p_desde timestamptz, p_ate timestamptz)
returns table (inicio timestamptz, fim timestamptz, recinto_id uuid)
language sql stable security definer set search_path = public as $$
  select r.inicio, r.fim, r.recinto_id from reservas r
   where r.profissional_id = p_prof and r.status in ('pendente', 'confirmada')
     and r.fim > p_desde and r.inicio < p_ate
  union all
  select b.inicio, b.fim, null from bloqueios b
   where b.profissional_id = p_prof and b.fim > p_desde and b.inicio < p_ate
$$;

-- ===================== REGRAS DAS RESERVAS =====================
-- Ao criar: força status inicial, preço e duração do serviço, e dados do vizinho
create or replace function public.reserva_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
declare s servicos; p profiles; desl int;
begin
  select * into s from servicos where id = new.servico_id and ativo;
  if s.id is null or s.profissional_id <> new.profissional_id then raise exception 'Serviço inválido'; end if;
  if exists (select 1 from profissionais where id = new.profissional_id and oculto) then raise exception 'Profissional indisponível'; end if;
  select * into p from profiles where id = new.vizinho_id;
  if new.inicio < now() + interval '1 hour' then raise exception 'Reserve com pelo menos 1 hora de antecedência'; end if;
  new.status := 'pendente';
  new.preco := s.preco;
  new.fim := new.inicio + make_interval(mins => s.duracao_min);
  new.recinto_id := coalesce(new.recinto_id, p.recinto_id);
  new.torre := coalesce(new.torre, p.torre);
  new.apto := coalesce(new.apto, p.apto);
  -- Respeita o deslocamento quando a reserva vizinha é em outro recinto
  select deslocamento_min into desl from profissionais where id = new.profissional_id;
  if exists (
    select 1 from reservas r where r.profissional_id = new.profissional_id
      and r.status in ('pendente', 'confirmada') and r.recinto_id <> new.recinto_id
      and tstzrange(r.inicio - make_interval(mins => desl), r.fim + make_interval(mins => desl)) && tstzrange(new.inicio, new.fim)
  ) then raise exception 'Horário sem tempo de deslocamento suficiente'; end if;
  if exists (select 1 from bloqueios b where b.profissional_id = new.profissional_id and tstzrange(b.inicio, b.fim) && tstzrange(new.inicio, new.fim)) then
    raise exception 'Horário bloqueado pelo profissional';
  end if;
  return new;
end $$;
create trigger reserva_antes_inserir before insert on reservas for each row execute function reserva_antes_inserir();

-- Mudanças de estado: só por funções (o update direto é bloqueado pela RLS)
create or replace function public.responder_reserva(p_id uuid, p_aceitar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update reservas set status = case when p_aceitar then 'confirmada'::status_reserva else 'recusada'::status_reserva end
   where id = p_id and profissional_id = auth.uid() and status = 'pendente';
  if not found then raise exception 'Reserva não encontrada ou já respondida'; end if;
end $$;

-- Cancelamento: com menos de 12 h conta como tardio e gera penalização
create or replace function public.cancelar_reserva(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r reservas; tarde boolean;
begin
  select * into r from reservas where id = p_id and auth.uid() in (vizinho_id, profissional_id) and status in ('pendente', 'confirmada');
  if r.id is null then raise exception 'Reserva não encontrada'; end if;
  tarde := r.status = 'confirmada' and r.inicio - now() < interval '12 hours';
  update reservas set status = 'cancelada', cancelada_por = auth.uid(), cancelada_tarde = tarde where id = p_id;
  if tarde then
    insert into penalizacoes (usuario_id, reserva_id, motivo) values (auth.uid(), p_id, 'Cancelamento com menos de 12 horas');
  end if;
end $$;

-- O vizinho confirma no dia anterior (se não confirmar, a reserva se mantém e o profissional vê o aviso)
create or replace function public.confirmar_presenca(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update reservas set confirmada_vizinho_em = now()
   where id = p_id and vizinho_id = auth.uid() and status = 'confirmada';
  if not found then raise exception 'Reserva não encontrada'; end if;
end $$;

-- Remarcar: só com mais de 12 h de antecedência
create or replace function public.remarcar_reserva(p_id uuid, p_inicio timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare r reservas; novo uuid;
begin
  select * into r from reservas where id = p_id and vizinho_id = auth.uid() and status in ('pendente', 'confirmada');
  if r.id is null then raise exception 'Reserva não encontrada'; end if;
  if r.inicio - now() < interval '12 hours' then raise exception 'Só é possível remarcar com mais de 12 horas'; end if;
  update reservas set status = 'cancelada', cancelada_por = auth.uid() where id = p_id;
  insert into reservas (vizinho_id, profissional_id, servico_id, recinto_id, torre, apto, inicio, fim, preco, observacoes)
  values (r.vizinho_id, r.profissional_id, r.servico_id, r.recinto_id, r.torre, r.apto, p_inicio, p_inicio + interval '1 minute', r.preco, r.observacoes)
  returning id into novo;
  return novo;
end $$;

-- Depois do horário: o profissional marca concluída ou ausência do cliente; o vizinho pode marcar ausência do profissional
create or replace function public.finalizar_reserva(p_id uuid, p_status status_reserva) returns void
language plpgsql security definer set search_path = public as $$
declare r reservas;
begin
  select * into r from reservas where id = p_id and status = 'confirmada';
  if r.id is null then raise exception 'Reserva não encontrada'; end if;
  if r.inicio > now() then raise exception 'A reserva ainda não começou'; end if;
  if p_status in ('concluida', 'ausencia_cliente') and auth.uid() <> r.profissional_id then raise exception 'Sem permissão'; end if;
  if p_status = 'ausencia_profissional' and auth.uid() <> r.vizinho_id then raise exception 'Sem permissão'; end if;
  if p_status not in ('concluida', 'ausencia_cliente', 'ausencia_profissional') then raise exception 'Estado inválido'; end if;
  update reservas set status = p_status where id = p_id;
  if p_status = 'ausencia_cliente' then
    insert into penalizacoes (usuario_id, reserva_id, motivo) values (r.vizinho_id, p_id, 'Não estava em casa');
  elsif p_status = 'ausencia_profissional' then
    insert into penalizacoes (usuario_id, reserva_id, motivo) values (r.profissional_id, p_id, 'Não compareceu');
  end if;
end $$;

-- Plano Flex: R$ 10 na primeira reserva concluída de cada cliente novo
create or replace function public.cobrar_cliente_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'concluida' and old.status <> 'concluida'
     and exists (select 1 from profissionais where id = new.profissional_id and plano = 'flex') then
    insert into cobrancas (profissional_id, tipo, valor, vizinho_id, referencia)
    values (new.profissional_id, 'flex_cliente_novo', 10, new.vizinho_id, 'Reserva ' || new.id)
    on conflict (profissional_id, vizinho_id, tipo) do nothing;
  end if;
  return new;
end $$;
create trigger cobrar_cliente_novo after update of status on reservas for each row execute function cobrar_cliente_novo();

-- ===================== ENCOMENDAS =====================
create or replace function public.encomenda_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr produtos_encomenda;
begin
  new.status := 'solicitada';
  if new.produto_id is not null then
    select * into pr from produtos_encomenda where id = new.produto_id and ativo and profissional_id = new.profissional_id;
    if pr.id is null then raise exception 'Produto inválido'; end if;
    if new.data_entrega < current_date + pr.antecedencia_dias then
      raise exception 'Este produto precisa de % dias de antecedência', pr.antecedencia_dias;
    end if;
    new.preco := coalesce(new.preco, pr.preco_base);
  end if;
  return new;
end $$;
create trigger encomenda_antes_inserir before insert on encomendas for each row execute function encomenda_antes_inserir();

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
  if p_status = 'entregue' and exists (select 1 from profissionais where id = e.profissional_id and plano = 'flex') then
    insert into cobrancas (profissional_id, tipo, valor, vizinho_id, referencia)
    values (e.profissional_id, 'flex_cliente_novo', 10, e.vizinho_id, 'Encomenda ' || e.id)
    on conflict (profissional_id, vizinho_id, tipo) do nothing;
  end if;
end $$;

-- ===================== AVALIAÇÕES =====================
create or replace function public.avaliacao_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reserva_id is not null and not exists (
    select 1 from reservas where id = new.reserva_id and vizinho_id = new.vizinho_id
      and profissional_id = new.profissional_id and status = 'concluida') then
    raise exception 'Só é possível avaliar reservas concluídas';
  end if;
  if new.encomenda_id is not null and not exists (
    select 1 from encomendas where id = new.encomenda_id and vizinho_id = new.vizinho_id
      and profissional_id = new.profissional_id and status = 'entregue') then
    raise exception 'Só é possível avaliar encomendas entregues';
  end if;
  return new;
end $$;
create trigger avaliacao_antes_inserir before insert on avaliacoes for each row execute function avaliacao_antes_inserir();

create or replace function public.recalcular_nota() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.profissional_id, old.profissional_id);
begin
  update profissionais set
    nota_media = coalesce((select round(avg(nota)::numeric, 2) from avaliacoes where profissional_id = pid), 0),
    n_avaliacoes = (select count(*) from avaliacoes where profissional_id = pid)
  where id = pid;
  return null;
end $$;
create trigger recalcular_nota after insert or update or delete on avaliacoes for each row execute function recalcular_nota();

-- ===================== CHAT =====================
create or replace function public.mensagem_depois_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update conversas set ultima_mensagem_em = new.created_at where id = new.conversa_id;
  return null;
end $$;
create trigger mensagem_depois_inserir after insert on mensagens for each row execute function mensagem_depois_inserir();

create or replace function public.marcar_lidas(p_conversa uuid) returns void
language sql security definer set search_path = public as $$
  update mensagens m set lida_em = now()
   from conversas c
   where m.conversa_id = c.id and c.id = p_conversa and auth.uid() in (c.vizinho_id, c.profissional_id)
     and m.autor_id <> auth.uid() and m.lida_em is null
$$;

-- ===================== PROTEÇÃO DE CAMPOS =====================
-- Usuário comum não muda is_admin, tipo, nem campos de plano/visibilidade
create or replace function public.proteger_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    new.is_admin := old.is_admin;
    new.tipo := old.tipo;
    new.recinto_id := old.recinto_id;
  end if;
  return new;
end $$;
create trigger proteger_profile before update on profiles for each row execute function proteger_profile();

create or replace function public.proteger_profissional() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    new.teste_ate := old.teste_ate;
    new.oculto := old.oculto;
    new.nota_media := old.nota_media;
    new.n_avaliacoes := old.n_avaliacoes;
    -- Pode escolher entre Flex e Pro, mas não voltar para teste
    if new.plano = 'teste' and old.plano <> 'teste' then new.plano := old.plano; end if;
  end if;
  return new;
end $$;
create trigger proteger_profissional before update on profissionais for each row execute function proteger_profissional();

-- Admin: trocar o código do recinto
create or replace function public.trocar_codigo_recinto(p_recinto uuid, p_codigo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  insert into recinto_codigos (recinto_id, codigo) values (p_recinto, upper(trim(p_codigo)))
  on conflict (recinto_id) do update set codigo = excluded.codigo, atualizado_em = now();
end $$;

-- ===================== RLS =====================
alter table recintos enable row level security;
alter table recinto_codigos enable row level security;
alter table profiles enable row level security;
alter table categorias enable row level security;
alter table profissionais enable row level security;
alter table profissional_privado enable row level security;
alter table profissional_recintos enable row level security;
alter table servicos enable row level security;
alter table produtos_encomenda enable row level security;
alter table fotos_profissional enable row level security;
alter table disponibilidade enable row level security;
alter table bloqueios enable row level security;
alter table reservas enable row level security;
alter table encomendas enable row level security;
alter table conversas enable row level security;
alter table mensagens enable row level security;
alter table avaliacoes enable row level security;
alter table favoritos enable row level security;
alter table penalizacoes enable row level security;
alter table cobrancas enable row level security;
alter table push_subscriptions enable row level security;
alter table denuncias enable row level security;
alter table configuracoes enable row level security;

-- Leitura pública (necessária no cadastro)
create policy "recintos: todos leem" on recintos for select using (true);
create policy "recintos: admin edita" on recintos for all using (is_admin()) with check (is_admin());
create policy "codigos: só admin" on recinto_codigos for all using (is_admin()) with check (is_admin());
create policy "categorias: todos leem" on categorias for select using (true);
create policy "categorias: admin edita" on categorias for all using (is_admin()) with check (is_admin());
create policy "config: todos leem" on configuracoes for select using (true);
create policy "config: admin edita" on configuracoes for all using (is_admin()) with check (is_admin());

-- Perfis: o próprio, profissionais (públicos), vizinhos só para quem tem relação
create policy "profiles: leitura" on profiles for select to authenticated using (
  id = auth.uid() or tipo = 'profissional' or is_admin() or tem_relacao_com(id)
);
create policy "profiles: edita o próprio" on profiles for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

create policy "profissionais: leitura" on profissionais for select to authenticated using (not oculto or id = auth.uid() or is_admin());
create policy "profissionais: edita o próprio" on profissionais for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());
create policy "privado: o próprio e admin" on profissional_privado for select to authenticated using (id = auth.uid() or is_admin());
create policy "privado: edita o próprio" on profissional_privado for update to authenticated using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

-- Catálogo do profissional: todos autenticados leem, o dono edita
create policy "prof_recintos: leitura" on profissional_recintos for select to authenticated using (true);
create policy "prof_recintos: dono" on profissional_recintos for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());
create policy "servicos: leitura" on servicos for select to authenticated using (true);
create policy "servicos: dono" on servicos for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());
create policy "produtos: leitura" on produtos_encomenda for select to authenticated using (true);
create policy "produtos: dono" on produtos_encomenda for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());
create policy "fotos: leitura" on fotos_profissional for select to authenticated using (true);
create policy "fotos: dono" on fotos_profissional for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());
create policy "disponibilidade: leitura" on disponibilidade for select to authenticated using (true);
create policy "disponibilidade: dono" on disponibilidade for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());
create policy "bloqueios: dono" on bloqueios for all to authenticated using (profissional_id = auth.uid()) with check (profissional_id = auth.uid());

-- Reservas: as partes leem; o vizinho cria; mudanças só por funções
create policy "reservas: partes leem" on reservas for select to authenticated using (auth.uid() in (vizinho_id, profissional_id) or is_admin());
create policy "reservas: vizinho cria" on reservas for insert to authenticated with check (
  vizinho_id = auth.uid() and exists (select 1 from profiles where id = auth.uid() and tipo = 'vizinho')
);

create policy "encomendas: partes leem" on encomendas for select to authenticated using (auth.uid() in (vizinho_id, profissional_id) or is_admin());
create policy "encomendas: vizinho cria" on encomendas for insert to authenticated with check (
  vizinho_id = auth.uid() and exists (select 1 from profiles where id = auth.uid() and tipo = 'vizinho')
);

-- Chat
create policy "conversas: partes leem" on conversas for select to authenticated using (auth.uid() in (vizinho_id, profissional_id));
create policy "conversas: vizinho inicia" on conversas for insert to authenticated with check (vizinho_id = auth.uid());
create policy "mensagens: partes leem" on mensagens for select to authenticated using (
  exists (select 1 from conversas c where c.id = conversa_id and auth.uid() in (c.vizinho_id, c.profissional_id))
);
create policy "mensagens: partes escrevem" on mensagens for insert to authenticated with check (
  autor_id = auth.uid() and exists (select 1 from conversas c where c.id = conversa_id and auth.uid() in (c.vizinho_id, c.profissional_id))
);

-- Avaliações: públicas para autenticados; o vizinho cria a sua
create policy "avaliacoes: leitura" on avaliacoes for select to authenticated using (true);
create policy "avaliacoes: vizinho cria" on avaliacoes for insert to authenticated with check (vizinho_id = auth.uid());

create policy "favoritos: dono" on favoritos for all to authenticated using (vizinho_id = auth.uid()) with check (vizinho_id = auth.uid());
create policy "penalizacoes: própria e admin" on penalizacoes for select to authenticated using (usuario_id = auth.uid() or is_admin());
create policy "cobrancas: própria e admin" on cobrancas for select to authenticated using (profissional_id = auth.uid() or is_admin());
create policy "cobrancas: admin edita" on cobrancas for all to authenticated using (is_admin()) with check (is_admin());
create policy "push: dono" on push_subscriptions for all to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "denuncias: autor cria" on denuncias for insert to authenticated with check (autor_id = auth.uid());
create policy "denuncias: admin" on denuncias for select to authenticated using (is_admin() or autor_id = auth.uid());
create policy "denuncias: admin edita" on denuncias for update to authenticated using (is_admin()) with check (is_admin());

-- Funções que o cliente pode chamar
revoke execute on function public.registrar_vizinho, public.registrar_profissional, public.horarios_ocupados,
  public.responder_reserva, public.cancelar_reserva, public.confirmar_presenca, public.remarcar_reserva,
  public.finalizar_reserva, public.atualizar_encomenda, public.marcar_lidas, public.trocar_codigo_recinto from anon, public;
grant execute on function public.registrar_vizinho, public.registrar_profissional, public.horarios_ocupados,
  public.responder_reserva, public.cancelar_reserva, public.confirmar_presenca, public.remarcar_reserva,
  public.finalizar_reserva, public.atualizar_encomenda, public.marcar_lidas, public.trocar_codigo_recinto to authenticated;
