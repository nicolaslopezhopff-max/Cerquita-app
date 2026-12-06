-- Cerquita: dados iniciais
insert into categorias (slug, nome, icone, tipo, ordem) values
  ('unhas', 'Unhas', 'sparkles', 'servico', 1),
  ('cabelo', 'Cabelo', 'scissors', 'servico', 2),
  ('massagem', 'Massagem', 'hand', 'servico', 3),
  ('depilacao', 'Depilação', 'feather', 'servico', 4),
  ('maquiagem', 'Maquiagem', 'brush', 'servico', 5),
  ('casa', 'Casa e reparos', 'wrench', 'servico', 6),
  ('doces', 'Bolos e doces', 'cake', 'encomenda', 7),
  ('comida', 'Comida', 'utensils', 'encomenda', 8),
  ('pets', 'Pets', 'paw', 'servico', 9),
  ('aulas', 'Aulas', 'book', 'servico', 10),
  ('outros', 'Outros', 'more', 'servico', 11);

-- Recinto inicial (renomear no painel de admin)
with r as (
  insert into recintos (nome, endereco) values ('Jardim das Perdizes', 'Jardim das Perdizes, São Paulo') returning id
)
insert into recinto_codigos (recinto_id, codigo)
select id, upper(substr(md5(random()::text), 1, 6)) from r;

insert into configuracoes (chave, valor) values
  ('precos', '{"flex_por_cliente": 10, "pro_mensal": 29, "teste_meses": 2}'),
  ('regras', '{"cancelamento_tardio_horas": 12, "remarcar_min_horas": 12, "antecedencia_min_horas": 1}'),
  ('pix', '{"chave": "", "nome": ""}');
