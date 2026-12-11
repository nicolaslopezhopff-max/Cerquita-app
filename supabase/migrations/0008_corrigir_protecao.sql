-- Correção: a proteção de campos bloqueava também as atualizações internas
-- (nota média após uma avaliação). Agora só vale para mudanças feitas
-- diretamente por um usuário comum pelo app.
create or replace function public.proteger_profissional() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 and not is_admin() then
    new.teste_ate := old.teste_ate;
    new.oculto := old.oculto;
    new.nota_media := old.nota_media;
    new.n_avaliacoes := old.n_avaliacoes;
    if new.plano = 'teste' and old.plano <> 'teste' then new.plano := old.plano; end if;
  end if;
  return new;
end $$;

create or replace function public.proteger_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and pg_trigger_depth() = 1 and not is_admin() then
    new.is_admin := old.is_admin;
    new.tipo := old.tipo;
    new.recinto_id := old.recinto_id;
  end if;
  return new;
end $$;

-- Recalcula as notas já existentes
update profissionais p set
  nota_media = coalesce((select round(avg(nota)::numeric, 2) from avaliacoes a where a.profissional_id = p.id), 0),
  n_avaliacoes = (select count(*) from avaliacoes a where a.profissional_id = p.id);
