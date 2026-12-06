-- Cerquita: esquema inicial
create extension if not exists btree_gist;

-- ===================== TIPOS =====================
create type tipo_usuario as enum ('vizinho', 'profissional');
create type plano_prof as enum ('teste', 'flex', 'pro');
create type status_reserva as enum ('pendente', 'confirmada', 'recusada', 'cancelada', 'concluida', 'ausencia_cliente', 'ausencia_profissional');
create type status_encomenda as enum ('solicitada', 'aceita', 'recusada', 'entregue', 'cancelada');
create type tipo_categoria as enum ('servico', 'encomenda');

