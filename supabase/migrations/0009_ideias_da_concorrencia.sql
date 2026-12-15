-- Ideias tiradas da concorrência (Booksy, Fresha, GetNinjas, Triider, Thumbtack, Nextdoor, Parafuzo):
-- central de avisos + push, confirmação automática, lista de espera, "hora de repetir", reservas recorrentes,
-- pedidos de orçamento, resposta a avaliações, ficha do cliente, números públicos e cartão do profissional.
-- Sem DROP nem DELETE: só acrescenta e substitui funções.

create extension if not exists pg_net;

-- Configuração privada (endereço e segredo do envio de push). Sem políticas: só funções do banco leem.
create table if not exists config_privada (
  chave text primary key,
  valor jsonb not null
);
alter table config_privada enable row level security;

-- ===================== PERFIL DO PROFISSIONAL =====================
alter table profissionais
  add column if not exists confirmacao_automatica boolean not null default false,
  add column if not exists formas_pagamento text[] not null default '{}',
  add column if not exists experiencia_anos int check (experiencia_anos between 0 and 60);

-- A cada quantos dias o serviço costuma se repetir (para o aviso "hora de repetir?")
alter table servicos add column if not exists retorno_dias int check (retorno_dias between 1 and 365);

-- ===================== AVISOS =====================
alter table push_subscriptions add column if not exists ativa boolean not null default true;

create table if not exists notificacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references profiles(id) on delete cascade,
  tipo text not null,
  titulo text not null,
  corpo text,
  link text,
  chave text,
  lida boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notificacoes_usuario on notificacoes (usuario_id, created_at desc);
alter table notificacoes enable row level security;
create policy "avisos: dono lê" on notificacoes for select to authenticated using (usuario_id = auth.uid());
create policy "avisos: dono marca como lido" on notificacoes for update to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy "avisos: dono apaga" on notificacoes for delete to authenticated using (usuario_id = auth.uid());

-- Envia o push pelo app (rota /api/push), de forma assíncrona (pg_net só dispara depois do commit)
create or replace function public.enviar_push(p_usuario uuid, p_titulo text, p_corpo text, p_link text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare subs jsonb; cfg jsonb;
begin
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'keys', chaves)) into subs
    from push_subscriptions where usuario_id = p_usuario and ativa;
  if subs is null then return; end if;
  select valor into cfg from config_privada where chave = 'push';
  if cfg is null or coalesce(cfg->>'url', '') = '' then return; end if;
  perform net.http_post(
    url := cfg->>'url',
    body := jsonb_build_object('subs', subs, 'titulo', p_titulo, 'corpo', p_corpo, 'link', p_link),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cerquita-segredo', cfg->>'segredo'),
    timeout_milliseconds := 8000
  );
exception when others then
  null; -- aviso nunca pode travar uma reserva
end $$;

-- Cria o aviso no app e manda o push. Com "chave", junta avisos parecidos (ex.: mensagens da mesma conversa).
create or replace function public.notificar(p_usuario uuid, p_tipo text, p_titulo text, p_corpo text, p_link text, p_chave text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_usuario is null then return; end if;
  if p_chave is not null then
    update notificacoes set titulo = p_titulo, corpo = p_corpo, link = p_link, created_at = now()
     where usuario_id = p_usuario and chave = p_chave and not lida;
    if not found then
      insert into notificacoes (usuario_id, tipo, titulo, corpo, link, chave) values (p_usuario, p_tipo, p_titulo, p_corpo, p_link, p_chave);
    end if;
  else
    insert into notificacoes (usuario_id, tipo, titulo, corpo, link) values (p_usuario, p_tipo, p_titulo, p_corpo, p_link);
  end if;
  perform enviar_push(p_usuario, p_titulo, p_corpo, p_link);
exception when others then
  null;
end $$;

-- Liga este aparelho à conta atual (se outra conta usava o mesmo celular, passa a ser desta)
create or replace function public.registrar_push(p_endpoint text, p_chaves jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or p_chaves->>'p256dh' is null or p_chaves->>'auth' is null then
    raise exception 'Inscrição inválida';
  end if;
  insert into push_subscriptions (usuario_id, endpoint, chaves, ativa)
  values (auth.uid(), p_endpoint, p_chaves, true)
  on conflict (endpoint) do update set usuario_id = excluded.usuario_id, chaves = excluded.chaves, ativa = true, created_at = now();
end $$;

-- O app desativa aparelhos que o navegador descartou (só com o segredo)
create or replace function public.remover_push(p_endpoint text, p_segredo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_segredo is null or p_segredo <> (select valor->>'segredo' from config_privada where chave = 'push') then
    raise exception 'Sem permissão';
  end if;
  update push_subscriptions set ativa = false where endpoint = p_endpoint;
end $$;

create or replace function public.quando_txt(t timestamptz) returns text
language sql stable set search_path = public as $$
  select to_char(t at time zone 'America/Sao_Paulo', 'DD/MM') || ' às ' || to_char(t at time zone 'America/Sao_Paulo', 'HH24:MI')
$$;

create or replace function public.reais(v numeric) returns text
language sql immutable set search_path = public as $$
  select 'R$ ' || replace(to_char(v, 'FM999999990.00'), '.', ',')
$$;

create or replace function public.primeiro_nome(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select split_part(nome, ' ', 1) from profiles where id = p_id
$$;

-- ===================== RESERVAS =====================
alter table reservas
  add column if not exists respondida_em timestamptz,
  add column if not exists lembrete_enviado boolean not null default false,
  add column if not exists retorno_avisado boolean not null default false,
  add column if not exists grupo_recorrencia uuid;

-- Igual a antes + confirmação automática para quem ligou essa opção
create or replace function public.reserva_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
declare s servicos; p profiles; pr profissionais;
begin
  select * into s from servicos where id = new.servico_id and ativo;
  if s.id is null or s.profissional_id <> new.profissional_id then raise exception 'Serviço inválido'; end if;
  select * into pr from profissionais where id = new.profissional_id;
  if pr.oculto then raise exception 'Profissional indisponível'; end if;
  select * into p from profiles where id = new.vizinho_id;
  if new.inicio < now() + interval '1 hour' then raise exception 'Reserve com pelo menos 1 hora de antecedência'; end if;
  new.preco := s.preco;
  new.fim := new.inicio + make_interval(mins => s.duracao_min);
  new.recinto_id := coalesce(new.recinto_id, p.recinto_id);
  new.torre := coalesce(new.torre, p.torre);
  new.apto := coalesce(new.apto, p.apto);
  new.lembrete_enviado := false;
  new.retorno_avisado := false;
  if pr.confirmacao_automatica then
    new.status := 'confirmada';
    new.respondida_em := now();
  else
    new.status := 'pendente';
    new.respondida_em := null;
  end if;
  -- Respeita o deslocamento quando a reserva vizinha é em outro recinto
  if exists (
    select 1 from reservas r where r.profissional_id = new.profissional_id
      and r.status in ('pendente', 'confirmada') and r.recinto_id <> new.recinto_id
      and tstzrange(r.inicio - make_interval(mins => pr.deslocamento_min), r.fim + make_interval(mins => pr.deslocamento_min)) && tstzrange(new.inicio, new.fim)
  ) then raise exception 'Horário sem tempo de deslocamento suficiente'; end if;
  if exists (select 1 from bloqueios b where b.profissional_id = new.profissional_id and tstzrange(b.inicio, b.fim) && tstzrange(new.inicio, new.fim)) then
    raise exception 'Horário bloqueado pelo profissional';
  end if;
  return new;
end $$;

-- Avisa o profissional da reserva nova (ou remarcada)
create or replace function public.reserva_depois_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
declare serv text;
begin
  select nome into serv from servicos where id = new.servico_id;
  if coalesce(current_setting('cerquita.remarcando', true), '') = 'sim' then
    perform notificar(new.profissional_id, 'reserva_nova', 'Reserva remarcada',
      primeiro_nome(new.vizinho_id) || ' mudou ' || serv || ' para ' || quando_txt(new.inicio) || '.'
      || case when new.status = 'pendente' then ' Toque para aceitar ou recusar.' else '' end, '/inicio');
  elsif new.status = 'confirmada' then
    perform notificar(new.profissional_id, 'reserva_nova', 'Nova reserva confirmada',
      primeiro_nome(new.vizinho_id) || ' marcou ' || serv || ' para ' || quando_txt(new.inicio) || ' (torre ' || coalesce(new.torre, '?') || ').', '/inicio');
  else
    perform notificar(new.profissional_id, 'reserva_nova', 'Novo pedido de reserva',
      primeiro_nome(new.vizinho_id) || ' quer ' || serv || ' em ' || quando_txt(new.inicio) || '. Toque para aceitar ou recusar.', '/inicio');
  end if;
  return null;
end $$;
create or replace trigger reserva_depois_inserir after insert on reservas for each row execute function reserva_depois_inserir();

-- Igual a antes + guarda quando respondeu (para o tempo de resposta)
create or replace function public.responder_reserva(p_id uuid, p_aceitar boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update reservas set status = case when p_aceitar then 'confirmada'::status_reserva else 'recusada'::status_reserva end,
                      respondida_em = now()
   where id = p_id and profissional_id = auth.uid() and status = 'pendente';
  if not found then raise exception 'Reserva não encontrada ou já respondida'; end if;
end $$;

-- Igual a antes, mas marca a transação para o aviso sair como "remarcada" (e não "cancelada" + "nova")
create or replace function public.remarcar_reserva(p_id uuid, p_inicio timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare r reservas; novo uuid;
begin
  select * into r from reservas where id = p_id and vizinho_id = auth.uid() and status in ('pendente', 'confirmada');
  if r.id is null then raise exception 'Reserva não encontrada'; end if;
  if r.inicio - now() < interval '12 hours' then raise exception 'Só é possível remarcar com mais de 12 horas'; end if;
  perform set_config('cerquita.remarcando', 'sim', true);
  update reservas set status = 'cancelada', cancelada_por = auth.uid() where id = p_id;
  insert into reservas (vizinho_id, profissional_id, servico_id, recinto_id, torre, apto, inicio, fim, preco, observacoes, grupo_recorrencia)
  values (r.vizinho_id, r.profissional_id, r.servico_id, r.recinto_id, r.torre, r.apto, p_inicio, p_inicio + interval '1 minute', r.preco, r.observacoes, r.grupo_recorrencia)
  returning id into novo;
  perform set_config('cerquita.remarcando', '', true);
  return novo;
end $$;

-- Avisos de mudança de estado da reserva
create or replace function public.reserva_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare serv text; pnome text; vnome text; q text;
begin
  if new.status is not distinct from old.status then return null; end if;
  select nome into serv from servicos where id = new.servico_id;
  pnome := primeiro_nome(new.profissional_id);
  vnome := primeiro_nome(new.vizinho_id);
  q := quando_txt(new.inicio);
  if new.status = 'confirmada' and old.status = 'pendente' then
    perform notificar(new.vizinho_id, 'reserva_confirmada', 'Reserva confirmada ✔', pnome || ' confirmou ' || serv || ' em ' || q || '.', '/reservas');
  elsif new.status = 'recusada' then
    perform notificar(new.vizinho_id, 'reserva_recusada', 'Reserva não aceita', pnome || ' não pode em ' || q || '. Escolha outro horário.', '/p/' || new.profissional_id);
  elsif new.status = 'cancelada' and coalesce(current_setting('cerquita.remarcando', true), '') = 'sim' then
    null; -- a nova reserva já avisa como "remarcada"
  elsif new.status = 'cancelada' then
    if new.cancelada_por = new.vizinho_id then
      perform notificar(new.profissional_id, 'reserva_cancelada', 'Reserva cancelada', vnome || ' cancelou ' || serv || ' de ' || q || '.', '/inicio');
    elsif new.cancelada_por = new.profissional_id then
      perform notificar(new.vizinho_id, 'reserva_cancelada', 'Reserva cancelada', pnome || ' cancelou ' || serv || ' de ' || q || '.', '/reservas');
    end if;
  elsif new.status = 'concluida' then
    perform notificar(new.vizinho_id, 'avaliar', 'Como foi com ' || pnome || '?', 'Sua avaliação ajuda os vizinhos a escolher.', '/reservas?aba=historico');
  elsif new.status = 'ausencia_cliente' then
    perform notificar(new.vizinho_id, 'penalizacao', 'Ausência registrada', pnome || ' informou que você não estava em casa em ' || q || '.', '/reservas?aba=historico');
  elsif new.status = 'ausencia_profissional' then
    perform notificar(new.profissional_id, 'penalizacao', 'Ausência registrada', vnome || ' informou que você não compareceu em ' || q || '.', '/perfil');
  end if;
  return null;
end $$;
create or replace trigger reserva_avisos after update on reservas for each row execute function reserva_avisos();

-- ===================== LISTA DE ESPERA =====================
create table if not exists lista_espera (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id) on delete cascade,
  profissional_id uuid not null references profissionais(id) on delete cascade,
  servico_id uuid references servicos(id) on delete cascade,
  data date not null,
  avisado_em timestamptz,
  created_at timestamptz not null default now(),
  unique (vizinho_id, profissional_id, data)
);
alter table lista_espera enable row level security;
create policy "espera: morador e profissional leem" on lista_espera for select to authenticated using (vizinho_id = auth.uid() or profissional_id = auth.uid());
create policy "espera: morador entra" on lista_espera for insert to authenticated with check (vizinho_id = auth.uid() and data >= (now() at time zone 'America/Sao_Paulo')::date);
create policy "espera: morador sai" on lista_espera for delete to authenticated using (vizinho_id = auth.uid());

-- Quando um horário é liberado, avisa quem está esperando aquele dia
create or replace function public.avisar_lista_espera() returns trigger
language plpgsql security definer set search_path = public as $$
declare e record; dia date; pnome text;
begin
  if old.status in ('pendente', 'confirmada') and new.status in ('cancelada', 'recusada') then
    dia := (new.inicio at time zone 'America/Sao_Paulo')::date;
    pnome := primeiro_nome(new.profissional_id);
    for e in select * from lista_espera where profissional_id = new.profissional_id and data = dia and avisado_em is null and vizinho_id <> new.vizinho_id loop
      perform notificar(e.vizinho_id, 'lista_espera', 'Abriu um horário com ' || pnome,
        'Liberou um horário em ' || to_char(dia, 'DD/MM') || '. Reserve antes que outra pessoa pegue.',
        '/reservar/' || coalesce(e.servico_id::text, new.servico_id::text));
      update lista_espera set avisado_em = now() where id = e.id;
    end loop;
  end if;
  return null;
end $$;
create or replace trigger avisar_lista_espera after update of status on reservas for each row execute function avisar_lista_espera();

-- ===================== ENCOMENDAS, MENSAGENS E AVALIAÇÕES =====================
create or replace function public.encomenda_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare prod text;
begin
  select nome into prod from produtos_encomenda where id = new.produto_id;
  prod := coalesce(prod, 'encomenda');
  if tg_op = 'INSERT' then
    perform notificar(new.profissional_id, 'encomenda_nova', 'Nova encomenda',
      primeiro_nome(new.vizinho_id) || ' pediu ' || prod || ' para ' || to_char(new.data_entrega, 'DD/MM') || '.', '/inicio');
  elsif new.status is distinct from old.status then
    if new.status = 'aceita' then
      perform notificar(new.vizinho_id, 'encomenda', 'Encomenda aceita ✔', primeiro_nome(new.profissional_id) || ' aceitou ' || prod || ' para ' || to_char(new.data_entrega, 'DD/MM') || '.', '/reservas?aba=encomendas');
    elsif new.status = 'recusada' then
      perform notificar(new.vizinho_id, 'encomenda', 'Encomenda não aceita', primeiro_nome(new.profissional_id) || ' não pode fazer ' || prod || ' nessa data.', '/reservas?aba=encomendas');
    elsif new.status = 'entregue' then
      perform notificar(new.vizinho_id, 'avaliar', 'Gostou de ' || prod || '?', 'Avalie ' || primeiro_nome(new.profissional_id) || ' e ajude os vizinhos.', '/reservas?aba=encomendas');
    elsif new.status = 'cancelada' then
      if auth.uid() = new.vizinho_id then
        perform notificar(new.profissional_id, 'encomenda', 'Encomenda cancelada', primeiro_nome(new.vizinho_id) || ' cancelou ' || prod || '.', '/inicio');
      else
        perform notificar(new.vizinho_id, 'encomenda', 'Encomenda cancelada', primeiro_nome(new.profissional_id) || ' cancelou ' || prod || '.', '/reservas?aba=encomendas');
      end if;
    end if;
  end if;
  return null;
end $$;
create or replace trigger encomenda_avisos after insert or update on encomendas for each row execute function encomenda_avisos();

-- Um aviso por conversa (vai sendo atualizado até a pessoa abrir)
create or replace function public.mensagem_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare c conversas; destino uuid;
begin
  if coalesce(current_setting('cerquita.silenciar_mensagem', true), '') = 'sim' then return null; end if;
  select * into c from conversas where id = new.conversa_id;
  destino := case when new.autor_id = c.vizinho_id then c.profissional_id else c.vizinho_id end;
  perform notificar(destino, 'mensagem', primeiro_nome(new.autor_id), left(new.texto, 140), '/mensagens/' || c.id, 'conversa:' || c.id);
  return null;
end $$;
create or replace trigger mensagem_avisos after insert on mensagens for each row execute function mensagem_avisos();

alter table avaliacoes
  add column if not exists resposta text check (length(resposta) <= 1000),
  add column if not exists respondida_em timestamptz;

create or replace function public.avaliacao_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notificar(new.profissional_id, 'avaliacao', 'Nova avaliação: ' || repeat('★', new.nota),
    primeiro_nome(new.vizinho_id) || coalesce(': “' || left(new.comentario, 100) || '”', ' avaliou seu atendimento.'), '/p/' || new.profissional_id);
  return null;
end $$;
create or replace trigger avaliacao_avisos after insert on avaliacoes for each row execute function avaliacao_avisos();

-- O profissional responde uma vez, em público
create or replace function public.responder_avaliacao(p_id uuid, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_texto), '') = '' then raise exception 'Escreva a resposta'; end if;
  update avaliacoes set resposta = trim(p_texto), respondida_em = now()
   where id = p_id and profissional_id = auth.uid() and resposta is null;
  if not found then raise exception 'Avaliação não encontrada ou já respondida'; end if;
end $$;

-- Avaliações públicas com a resposta (substitui avaliacoes_do_profissional, que continua existindo)
create or replace function public.avaliacoes_publicas(p_prof uuid)
returns table (id uuid, nota int, comentario text, created_at timestamptz, autor text, resposta text, respondida_em timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.nota, a.comentario, a.created_at, split_part(p.nome, ' ', 1), a.resposta, a.respondida_em
    from avaliacoes a join profiles p on p.id = a.vizinho_id
   where a.profissional_id = p_prof
   order by a.created_at desc
   limit 50
$$;

-- ===================== FICHA DO CLIENTE =====================
create table if not exists notas_cliente (
  profissional_id uuid not null references profissionais(id) on delete cascade,
  vizinho_id uuid not null references profiles(id) on delete cascade,
  texto text not null check (length(texto) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (profissional_id, vizinho_id)
);
alter table notas_cliente enable row level security;
create policy "fichas: só o profissional" on notas_cliente for all to authenticated
  using (profissional_id = auth.uid()) with check (profissional_id = auth.uid() and tem_relacao_com(vizinho_id));

-- ===================== ORÇAMENTOS =====================
do $$ begin
  create type status_pedido as enum ('aberto', 'contratado', 'cancelado');
exception when duplicate_object then null; end $$;

create table if not exists pedidos (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id) on delete cascade,
  recinto_id uuid not null references recintos(id),
  torre text,
  categoria_id int not null references categorias(id),
  titulo text not null check (length(titulo) between 3 and 120),
  descricao text check (length(descricao) <= 2000),
  foto_url text,
  quando text check (length(quando) <= 120),
  status status_pedido not null default 'aberto',
  proposta_aceita uuid,
  created_at timestamptz not null default now(),
  expira_em timestamptz not null default now() + interval '7 days'
);
create index if not exists pedidos_abertos on pedidos (categoria_id, recinto_id, status);

create table if not exists propostas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references pedidos(id) on delete cascade,
  profissional_id uuid not null references profissionais(id) on delete cascade,
  valor numeric(10, 2) check (valor >= 0),
  mensagem text not null check (length(mensagem) between 1 and 1000),
  quando text check (length(quando) <= 120),
  status text not null default 'enviada' check (status in ('enviada', 'aceita', 'recusada')),
  created_at timestamptz not null default now(),
  unique (pedido_id, profissional_id)
);

-- O profissional vê pedidos abertos da sua categoria nos condomínios que atende (ou os que já respondeu)
create or replace function public.pro_ve_pedido(p_pedido uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from pedidos pe
      join profissionais pr on pr.id = auth.uid() and pr.categoria_id = pe.categoria_id and not pr.oculto
      join profissional_recintos prr on prr.profissional_id = pr.id and prr.recinto_id = pe.recinto_id
     where pe.id = p_pedido and pe.status = 'aberto' and pe.expira_em > now()
  ) or exists (select 1 from propostas where pedido_id = p_pedido and profissional_id = auth.uid())
$$;
create or replace function public.dono_do_pedido(p_pedido uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pedidos where id = p_pedido and vizinho_id = auth.uid())
$$;

alter table pedidos enable row level security;
alter table propostas enable row level security;
create policy "pedidos: leitura" on pedidos for select to authenticated using (vizinho_id = auth.uid() or is_admin() or pro_ve_pedido(id));
create policy "pedidos: morador cria" on pedidos for insert to authenticated with check (
  vizinho_id = auth.uid() and exists (select 1 from profiles where id = auth.uid() and tipo = 'vizinho'));
create policy "propostas: leitura" on propostas for select to authenticated using (profissional_id = auth.uid() or dono_do_pedido(pedido_id) or is_admin());
create policy "propostas: profissional envia" on propostas for insert to authenticated with check (profissional_id = auth.uid() and pro_ve_pedido(pedido_id));
create policy "propostas: profissional retira" on propostas for delete to authenticated using (profissional_id = auth.uid() and status = 'enviada');

create or replace function public.pedido_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  select * into p from profiles where id = new.vizinho_id;
  new.recinto_id := p.recinto_id;
  new.torre := p.torre;
  new.status := 'aberto';
  new.proposta_aceita := null;
  new.created_at := now();
  new.expira_em := now() + interval '7 days';
  return new;
end $$;
create or replace trigger pedido_antes_inserir before insert on pedidos for each row execute function pedido_antes_inserir();

create or replace function public.pedido_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  for pid in select pr.id from profissionais pr join profissional_recintos prr on prr.profissional_id = pr.id
              where pr.categoria_id = new.categoria_id and prr.recinto_id = new.recinto_id and not pr.oculto loop
    perform notificar(pid, 'orcamento', 'Pedido de orçamento: ' || left(new.titulo, 60),
      'Um morador da torre ' || coalesce(new.torre, '?') || ' precisa de ajuda. Envie sua proposta.', '/orcamentos');
  end loop;
  return null;
end $$;
create or replace trigger pedido_avisos after insert on pedidos for each row execute function pedido_avisos();

create or replace function public.proposta_antes_inserir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pedidos where id = new.pedido_id and status = 'aberto' and expira_em > now()) then
    raise exception 'Este pedido não está mais aberto';
  end if;
  new.status := 'enviada';
  new.created_at := now();
  return new;
end $$;
create or replace trigger proposta_antes_inserir before insert on propostas for each row execute function proposta_antes_inserir();

create or replace function public.proposta_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare pe pedidos;
begin
  select * into pe from pedidos where id = new.pedido_id;
  perform notificar(pe.vizinho_id, 'proposta', 'Nova proposta de ' || primeiro_nome(new.profissional_id),
    coalesce(reais(new.valor) || ' · ', '') || left(new.mensagem, 100), '/orcamentos/' || pe.id);
  return null;
end $$;
create or replace trigger proposta_avisos after insert on propostas for each row execute function proposta_avisos();

-- O morador aceita uma proposta: fecha o pedido, recusa as outras, abre o chat e avisa todo mundo
create or replace function public.aceitar_proposta(p_proposta uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare pr propostas; pe pedidos; conv uuid; outro uuid;
begin
  select * into pr from propostas where id = p_proposta;
  select * into pe from pedidos where id = pr.pedido_id;
  if pe.id is null or pe.vizinho_id <> auth.uid() then raise exception 'Pedido não encontrado'; end if;
  if pe.status <> 'aberto' then raise exception 'Este pedido já foi fechado'; end if;
  update propostas set status = case when id = p_proposta then 'aceita' else 'recusada' end where pedido_id = pe.id;
  update pedidos set status = 'contratado', proposta_aceita = p_proposta where id = pe.id;
  insert into conversas (vizinho_id, profissional_id) values (pe.vizinho_id, pr.profissional_id)
    on conflict (vizinho_id, profissional_id) do update set ultima_mensagem_em = now()
    returning id into conv;
  perform set_config('cerquita.silenciar_mensagem', 'sim', true); -- o aviso abaixo já cobre a mensagem
  insert into mensagens (conversa_id, autor_id, texto)
    values (conv, pe.vizinho_id, 'Aceitei sua proposta para: ' || pe.titulo || coalesce(' (' || reais(pr.valor) || ')', '') || '. Vamos combinar os detalhes?');
  perform set_config('cerquita.silenciar_mensagem', '', true);
  perform notificar(pr.profissional_id, 'proposta_aceita', 'Sua proposta foi aceita! 🎉', pe.titulo, '/mensagens/' || conv);
  for outro in select profissional_id from propostas where pedido_id = pe.id and id <> p_proposta loop
    perform notificar(outro, 'proposta_recusada', 'Pedido fechado', 'O morador escolheu outra proposta para: ' || left(pe.titulo, 60), '/orcamentos');
  end loop;
  -- Flex fora do teste: cliente novo vindo de orçamento conta como cliente novo (uma vez por cliente)
  if exists (select 1 from profissionais where id = pr.profissional_id and plano = 'flex' and teste_ate < current_date) then
    insert into cobrancas (profissional_id, tipo, valor, vizinho_id, referencia)
    values (pr.profissional_id, 'flex_cliente_novo', 10, pe.vizinho_id, 'Orçamento ' || pe.id)
    on conflict (profissional_id, vizinho_id, tipo) do nothing;
  end if;
  return conv;
end $$;

create or replace function public.cancelar_pedido(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update pedidos set status = 'cancelado' where id = p_pedido and vizinho_id = auth.uid() and status = 'aberto';
  if not found then raise exception 'Pedido não encontrado'; end if;
end $$;

-- ===================== NÚMEROS PÚBLICOS E CARTÃO =====================
-- Atendimentos, clientes que voltaram, vizinhos do MEU condomínio que contrataram, tempo de resposta e destaque
create or replace function public.estatisticas_profissionais(p_ids uuid[])
returns table (profissional_id uuid, atendimentos int, clientes_que_voltaram int, vizinhos_do_condominio int,
               favoritos int, resposta_min int, destaque boolean)
language sql stable security definer set search_path = public as $$
  with meu as (select recinto_id from profiles where id = auth.uid()),
  feitos as (
    select r.profissional_id, r.vizinho_id from reservas r where r.profissional_id = any(p_ids) and r.status = 'concluida'
    union all
    select e.profissional_id, e.vizinho_id from encomendas e where e.profissional_id = any(p_ids) and e.status = 'entregue'
  ),
  por_cliente as (select profissional_id, vizinho_id, count(*) n from feitos group by 1, 2),
  resp as (
    select r.profissional_id,
           percentile_cont(0.5) within group (order by extract(epoch from (r.respondida_em - r.created_at)) / 60) as med
      from reservas r
     where r.profissional_id = any(p_ids) and r.respondida_em is not null and r.created_at > now() - interval '90 days'
     group by 1
  )
  select pr.id,
         coalesce((select sum(n) from por_cliente pc where pc.profissional_id = pr.id), 0)::int,
         coalesce((select count(*) from por_cliente pc where pc.profissional_id = pr.id and pc.n >= 2), 0)::int,
         coalesce((select count(*) from por_cliente pc join profiles pv on pv.id = pc.vizinho_id
                    where pc.profissional_id = pr.id and pv.recinto_id = (select recinto_id from meu)), 0)::int,
         (select count(*) from favoritos f where f.profissional_id = pr.id)::int,
         (select round(med)::int from resp where resp.profissional_id = pr.id),
         (pr.nota_media >= 4.8 and pr.n_avaliacoes >= 5
           and (select count(*) from penalizacoes pe where pe.usuario_id = pr.id and pe.created_at > now() - interval '90 days') <= 1
           and coalesce((select med from resp where resp.profissional_id = pr.id), 0) <= 240)
    from profissionais pr
   where pr.id = any(p_ids)
$$;

-- Cartão público (sem login) para o profissional divulgar
create or replace function public.cartao_profissional(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', pr.id, 'nome', p.nome, 'foto_url', p.foto_url, 'bio', pr.bio,
    'categoria', c.nome, 'categoria_slug', c.slug,
    'nota', pr.nota_media, 'n_avaliacoes', pr.n_avaliacoes,
    'experiencia_anos', pr.experiencia_anos, 'formas_pagamento', pr.formas_pagamento,
    'condominios', (select coalesce(jsonb_agg(rc.nome order by rc.nome), '[]') from profissional_recintos x join recintos rc on rc.id = x.recinto_id where x.profissional_id = pr.id),
    'servicos', (select coalesce(jsonb_agg(jsonb_build_object('nome', s.nome, 'preco', s.preco, 'duracao_min', s.duracao_min) order by s.preco), '[]') from servicos s where s.profissional_id = pr.id and s.ativo),
    'produtos', (select coalesce(jsonb_agg(jsonb_build_object('nome', x.nome, 'preco_base', x.preco_base) order by x.preco_base), '[]') from produtos_encomenda x where x.profissional_id = pr.id and x.ativo)
  )
  from profissionais pr join profiles p on p.id = pr.id left join categorias c on c.id = pr.categoria_id
  where pr.id = p_id and not pr.oculto
$$;

-- Para o convite: nome e código do condomínio do morador
create or replace function public.meu_codigo_condominio() returns table (condominio text, codigo text)
language sql stable security definer set search_path = public as $$
  select rc.nome, cc.codigo from profiles p
    join recintos rc on rc.id = p.recinto_id
    join recinto_codigos cc on cc.recinto_id = rc.id
   where p.id = auth.uid() and p.tipo = 'vizinho'
$$;

-- ===================== LEMBRETES AUTOMÁTICOS =====================
-- Véspera: avisa morador e profissional das reservas confirmadas para daqui a ~24 h
create or replace function public.enviar_lembretes() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select rs.*, s.nome serv from reservas rs join servicos s on s.id = rs.servico_id
            where rs.status = 'confirmada' and not rs.lembrete_enviado
              and rs.inicio between now() + interval '20 hours' and now() + interval '28 hours' loop
    perform notificar(r.vizinho_id, 'lembrete', 'Amanhã: ' || r.serv,
      'Com ' || primeiro_nome(r.profissional_id) || ' às ' || to_char(r.inicio at time zone 'America/Sao_Paulo', 'HH24:MI') || '. Confirme que vai estar em casa.', '/reservas');
    perform notificar(r.profissional_id, 'lembrete', 'Amanhã às ' || to_char(r.inicio at time zone 'America/Sao_Paulo', 'HH24:MI'),
      r.serv || ' com ' || primeiro_nome(r.vizinho_id) || ', torre ' || coalesce(r.torre, '?') || ' apto ' || coalesce(r.apto, '?') || '.', '/inicio');
    update reservas set lembrete_enviado = true where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- "Hora de repetir?": depois dos dias que o profissional definiu para o serviço
create or replace function public.avisar_retornos() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select rs.id, rs.vizinho_id, rs.profissional_id, rs.servico_id, rs.inicio, s.nome serv, s.retorno_dias
             from reservas rs join servicos s on s.id = rs.servico_id
            where rs.status = 'concluida' and not rs.retorno_avisado and s.retorno_dias is not null and s.ativo
              and rs.inicio + make_interval(days => s.retorno_dias) <= now()
              and rs.inicio > now() - interval '180 days'
              and not exists (select 1 from reservas o where o.vizinho_id = rs.vizinho_id and o.profissional_id = rs.profissional_id
                               and o.inicio > rs.inicio and o.status in ('pendente', 'confirmada', 'concluida')) loop
    perform notificar(r.vizinho_id, 'retorno', 'Hora de repetir ' || r.serv || '?',
      'Já faz ' || (now()::date - (r.inicio at time zone 'America/Sao_Paulo')::date) || ' dias desde a última com ' || primeiro_nome(r.profissional_id) || '. Reserve em dois toques.',
      '/reservar/' || r.servico_id);
    update reservas set retorno_avisado = true where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.schedule('lembretes-vespera', '5 * * * *', $$select public.enviar_lembretes()$$);
select cron.schedule('lembretes-retorno', '0 13 * * *', $$select public.avisar_retornos()$$);

-- ===================== ADMIN =====================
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
    'pedidos_abertos', (select count(*) from pedidos where status = 'aberto' and expira_em > now()),
    'pedidos_contratados', (select count(*) from pedidos where status = 'contratado'),
    'lista_espera', (select count(*) from lista_espera where avisado_em is null),
    'push_ativos', (select count(distinct usuario_id) from push_subscriptions where ativa),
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

-- ===================== PERMISSÕES =====================
revoke execute on function public.enviar_push(uuid, text, text, text), public.notificar(uuid, text, text, text, text, text),
  public.reserva_depois_inserir(), public.reserva_avisos(), public.avisar_lista_espera(), public.encomenda_avisos(),
  public.mensagem_avisos(), public.avaliacao_avisos(), public.pedido_antes_inserir(), public.pedido_avisos(),
  public.proposta_antes_inserir(), public.proposta_avisos(), public.enviar_lembretes(), public.avisar_retornos(),
  public.primeiro_nome(uuid)
  from public, anon, authenticated;
revoke execute on function public.responder_avaliacao(uuid, text), public.aceitar_proposta(uuid), public.cancelar_pedido(uuid),
  public.estatisticas_profissionais(uuid[]), public.meu_codigo_condominio(), public.pro_ve_pedido(uuid), public.dono_do_pedido(uuid),
  public.avaliacoes_publicas(uuid), public.registrar_push(text, jsonb)
  from public, anon;
grant execute on function public.responder_avaliacao(uuid, text), public.aceitar_proposta(uuid), public.cancelar_pedido(uuid),
  public.estatisticas_profissionais(uuid[]), public.meu_codigo_condominio(), public.pro_ve_pedido(uuid), public.dono_do_pedido(uuid),
  public.avaliacoes_publicas(uuid), public.registrar_push(text, jsonb)
  to authenticated;
grant execute on function public.cartao_profissional(uuid), public.remover_push(text, text) to anon, authenticated;

alter publication supabase_realtime add table notificacoes, propostas;
