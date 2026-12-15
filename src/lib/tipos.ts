export type Categoria = { id: number; slug: string; nome: string; tipo: "servico" | "encomenda" };

export type Servico = { id: string; profissional_id: string; nome: string; descricao: string | null; preco: number; duracao_min: number; ativo: boolean; retorno_dias: number | null };

export type Opcao = { nome: string; valores: string[] };
export type Produto = { id: string; profissional_id: string; nome: string; descricao: string | null; preco_base: number; opcoes: Opcao[]; antecedencia_dias: number; ativo: boolean };

export type Disponibilidade = { id: string; profissional_id: string; dia_semana: number; hora_inicio: string; hora_fim: string };

export type PerfilPublico = { nome: string; foto_url: string | null };

export type ProfissionalLista = {
  id: string;
  bio: string | null;
  nota_media: number;
  n_avaliacoes: number;
  categoria_id: number | null;
  deslocamento_min: number;
  confirmacao_automatica: boolean;
  perfil: PerfilPublico;
  servicos: { nome: string; descricao: string | null; preco: number; ativo: boolean }[];
  produtos_encomenda: { nome: string; descricao: string | null; preco_base: number; ativo: boolean }[];
};

export type Reserva = {
  id: string;
  vizinho_id: string;
  profissional_id: string;
  servico_id: string;
  recinto_id: string;
  torre: string | null;
  apto: string | null;
  inicio: string;
  fim: string;
  preco: number;
  observacoes: string | null;
  status: string;
  confirmada_vizinho_em: string | null;
  cancelada_por: string | null;
  cancelada_tarde: boolean;
  grupo_recorrencia: string | null;
  created_at: string;
};

export type Encomenda = {
  id: string;
  vizinho_id: string;
  profissional_id: string;
  produto_id: string | null;
  data_entrega: string;
  detalhes: string | null;
  preco: number | null;
  status: string;
  created_at: string;
};

/** Números públicos de um profissional (função estatisticas_profissionais) */
export type Estatistica = {
  profissional_id: string;
  atendimentos: number;
  clientes_que_voltaram: number;
  vizinhos_do_condominio: number;
  favoritos: number;
  resposta_min: number | null;
  destaque: boolean;
};

export const FORMAS_PAGAMENTO = ["Pix", "Dinheiro", "Cartão"] as const;
