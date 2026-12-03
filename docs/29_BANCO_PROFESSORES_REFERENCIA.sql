-- Execute no SQL Editor do Supabase do BI. Requer o script 26 já instalado.
-- Guarda a referência do Banco de Professores com a mesma restrição institucional do cadastro.
begin;

create table if not exists public.bi_professores_referencia (
  id boolean primary key default true check (id),
  versao integer not null default 0,
  registros jsonb not null default '[]'::jsonb check (jsonb_typeof(registros) = 'array'),
  arquivo text not null default '',
  publicado_em timestamptz,
  publicado_por uuid
);
insert into public.bi_professores_referencia default values on conflict (id) do nothing;

alter table public.bi_professores_referencia enable row level security;
drop policy if exists bi_professores_referencia_leitura on public.bi_professores_referencia;
create policy bi_professores_referencia_leitura on public.bi_professores_referencia
  for select to authenticated using (public.bi_equipes_acesso_permitido());
revoke all on table public.bi_professores_referencia from public, anon, authenticated;
grant select on table public.bi_professores_referencia to authenticated;

create or replace function public.bi_professores_publicar_referencia(p_registros jsonb, p_versao integer, p_arquivo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_linha jsonb;
  v_campos constant text[] := array['docente','email','ies','origem','vinculo_ref',
    'formacao','uc','semestre','avaliacao','avaliacao_qualidade','comentarios'];
begin
  if not public.bi_equipes_acesso_permitido() then
    raise exception 'Acesso institucional necessário.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_registros) is distinct from 'array' then
    raise exception 'Envie uma lista de linhas.';
  end if;
  if jsonb_array_length(p_registros) not between 1 and 10000 or octet_length(p_registros::text) > 10000000 then
    raise exception 'Referência vazia ou acima do limite.';
  end if;
  for v_linha in select value from jsonb_array_elements(p_registros) loop
    if jsonb_typeof(v_linha) is distinct from 'object' or not (v_linha ?& v_campos)
       or v_linha - v_campos <> '{}'::jsonb or length(v_linha::text) > 50000 then
      raise exception 'Linha da referência inválida.';
    end if;
    if exists (select 1 from jsonb_each(v_linha) where jsonb_typeof(value) <> 'string')
       or btrim(v_linha->>'docente') = '' or btrim(v_linha->>'ies') = '' or btrim(v_linha->>'uc') = ''
       or v_linha->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       or v_linha->>'semestre' !~ '^[0-9]{4}\.[0-9]+$' then
      raise exception 'Docente, e-mail, IES, UC ou semestre inválido na referência.';
    end if;
  end loop;

  update public.bi_professores_referencia
  set registros = p_registros,
      versao = versao + 1,
      arquivo = left(coalesce(p_arquivo,''),250),
      publicado_em = clock_timestamp(),
      publicado_por = auth.uid()
  where id and versao = p_versao;
  if not found then
    raise exception 'Outra referência foi publicada. Atualize o banco e confira a prévia novamente.'
      using errcode = '40001';
  end if;
  return jsonb_array_length(p_registros);
end;
$$;

revoke all on function public.bi_professores_publicar_referencia(jsonb,integer,text) from public, anon, authenticated;
grant execute on function public.bi_professores_publicar_referencia(jsonb,integer,text) to authenticated;
notify pgrst, 'reload schema';
commit;
