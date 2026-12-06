-- ===================== TABELAS =====================
create table recintos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  endereco text,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

-- Código de acesso do recinto (só admin lê)
create table recinto_codigos (
  recinto_id uuid primary key references recintos(id) on delete cascade,
  codigo text not null,
  atualizado_em timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  tipo tipo_usuario not null,
  nome text not null,
  foto_url text,
  recinto_id uuid references recintos(id),
  torre text,
  apto text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table categorias (
  id serial primary key,
  slug text unique not null,
  nome text not null,
  icone text,
  tipo tipo_categoria not null default 'servico',
  ordem int not null default 0
);

create table profissionais (
  id uuid primary key references profiles(id) on delete cascade,
  categoria_id int references categorias(id),
  bio text,
  plano plano_prof not null default 'teste',
  teste_ate date not null default (current_date + interval '2 months'),
  deslocamento_min int not null default 20 check (deslocamento_min between 0 and 120),
  oculto boolean not null default false,
  nota_media numeric(3,2) not null default 0,
  n_avaliacoes int not null default 0,
  created_at timestamptz not null default now()
);

-- Dados privados do profissional (CPF/MEI): só ele e o admin
create table profissional_privado (
  id uuid primary key references profissionais(id) on delete cascade,
  cpf_mei text not null,
  telefone text
);

create table profissional_recintos (
  profissional_id uuid references profissionais(id) on delete cascade,
  recinto_id uuid references recintos(id) on delete cascade,
  primary key (profissional_id, recinto_id)
);

create table servicos (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  nome text not null,
  descricao text,
  preco numeric(10,2) not null check (preco >= 0),
  duracao_min int not null check (duracao_min between 5 and 600),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table produtos_encomenda (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  nome text not null,
  descricao text,
  preco_base numeric(10,2) not null check (preco_base >= 0),
  opcoes jsonb not null default '[]',
  antecedencia_dias int not null default 2 check (antecedencia_dias >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table fotos_profissional (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  url text not null,
  ordem int not null default 0
);

create table disponibilidade (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  dia_semana int not null check (dia_semana between 0 and 6),
  hora_inicio time not null,
  hora_fim time not null check (hora_fim > hora_inicio)
);

create table bloqueios (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  motivo text
);

create table reservas (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id),
  profissional_id uuid not null references profissionais(id),
  servico_id uuid not null references servicos(id),
  recinto_id uuid not null references recintos(id),
  torre text,
  apto text,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  preco numeric(10,2) not null,
  observacoes text,
  status status_reserva not null default 'pendente',
  confirmada_vizinho_em timestamptz,
  cancelada_por uuid references profiles(id),
  cancelada_tarde boolean not null default false,
  created_at timestamptz not null default now(),
  -- Um profissional não pode ter duas reservas ativas sobrepostas
  constraint sem_sobreposicao exclude using gist (
    profissional_id with =,
    tstzrange(inicio, fim) with &&
  ) where (status in ('pendente', 'confirmada'))
);

create table encomendas (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id),
  profissional_id uuid not null references profissionais(id),
  produto_id uuid references produtos_encomenda(id),
  data_entrega date not null,
  detalhes text,
  preco numeric(10,2),
  status status_encomenda not null default 'solicitada',
  created_at timestamptz not null default now()
);

create table conversas (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id) on delete cascade,
  profissional_id uuid not null references profissionais(id) on delete cascade,
  ultima_mensagem_em timestamptz not null default now(),
  unique (vizinho_id, profissional_id)
);

create table mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references conversas(id) on delete cascade,
  autor_id uuid not null references profiles(id),
  texto text not null check (length(texto) between 1 and 4000),
  lida_em timestamptz,
  created_at timestamptz not null default now()
);

create table avaliacoes (
  id uuid primary key default gen_random_uuid(),
  vizinho_id uuid not null references profiles(id),
  profissional_id uuid not null references profissionais(id),
  reserva_id uuid unique references reservas(id),
  encomenda_id uuid unique references encomendas(id),
  nota int not null check (nota between 1 and 5),
  comentario text,
  created_at timestamptz not null default now(),
  check ((reserva_id is not null) <> (encomenda_id is not null))
);

create table favoritos (
  vizinho_id uuid references profiles(id) on delete cascade,
  profissional_id uuid references profissionais(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (vizinho_id, profissional_id)
);

create table penalizacoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references profiles(id) on delete cascade,
  reserva_id uuid references reservas(id),
  motivo text not null,
  created_at timestamptz not null default now()
);

-- Cobranças (Flex: R$ 10 por cliente novo; Pro: R$ 29/mês). Pagas por Pix e marcadas pelo admin.
create table cobrancas (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references profissionais(id) on delete cascade,
  tipo text not null check (tipo in ('flex_cliente_novo', 'pro_mensal')),
  valor numeric(10,2) not null,
  referencia text,
  vizinho_id uuid references profiles(id),
  pago boolean not null default false,
  pago_em timestamptz,
  created_at timestamptz not null default now(),
  unique (profissional_id, vizinho_id, tipo)
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references profiles(id) on delete cascade,
  endpoint text unique not null,
  chaves jsonb not null,
  created_at timestamptz not null default now()
);

create table denuncias (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null references profiles(id),
  alvo_id uuid not null references profiles(id),
  motivo text not null,
  resolvida boolean not null default false,
  created_at timestamptz not null default now()
);

create table configuracoes (
  chave text primary key,
  valor jsonb not null
);

-- ===================== ÍNDICES =====================
create index on reservas (profissional_id, inicio);
create index on reservas (vizinho_id, inicio);
create index on encomendas (profissional_id, data_entrega);
create index on encomendas (vizinho_id);
create index on mensagens (conversa_id, created_at);
create index on servicos (profissional_id);
create index on produtos_encomenda (profissional_id);
create index on disponibilidade (profissional_id);
create index on bloqueios (profissional_id, inicio);
create index on avaliacoes (profissional_id);
create index on profissionais (categoria_id);
create index on cobrancas (profissional_id, pago);
create index on penalizacoes (usuario_id);
