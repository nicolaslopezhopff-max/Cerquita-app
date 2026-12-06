-- Funções de trigger não devem ser chamáveis pela API
revoke execute on function public.avaliacao_antes_inserir(), public.cobrar_cliente_novo(), public.encomenda_antes_inserir(),
  public.mensagem_depois_inserir(), public.proteger_profile(), public.proteger_profissional(),
  public.recalcular_nota(), public.reserva_antes_inserir() from public, anon, authenticated;

-- Auxiliares usadas nas políticas: só usuários autenticados
revoke execute on function public.is_admin(), public.is_profissional(), public.tem_relacao_com(uuid) from public, anon;
grant execute on function public.is_admin(), public.is_profissional(), public.tem_relacao_com(uuid) to authenticated;

-- Políticas de admin só para autenticados (anon continua lendo recintos, categorias e configurações)
drop policy "recintos: admin edita" on recintos;
create policy "recintos: admin edita" on recintos for all to authenticated using (is_admin()) with check (is_admin());
drop policy "codigos: só admin" on recinto_codigos;
create policy "codigos: só admin" on recinto_codigos for all to authenticated using (is_admin()) with check (is_admin());
drop policy "categorias: admin edita" on categorias;
create policy "categorias: admin edita" on categorias for all to authenticated using (is_admin()) with check (is_admin());
drop policy "config: admin edita" on configuracoes;
create policy "config: admin edita" on configuracoes for all to authenticated using (is_admin()) with check (is_admin());

-- Extensão fora do schema public
create schema if not exists extensions;
alter extension btree_gist set schema extensions;
