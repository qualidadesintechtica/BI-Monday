-- Execute no SQL Editor do Supabase do BI após o script 29.
-- Aceita data de desligamento, titulação e Lattes opcionais.
begin;

create or replace function public.bi_professores_publicar_referencia(p_registros jsonb, p_versao integer, p_arquivo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_linha jsonb;
  v_data text;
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
       or v_linha - (v_campos || array['data_desligamento','titulacao','lattes']) <> '{}'::jsonb or length(v_linha::text) > 50000 then
      raise exception 'Linha da referência inválida.';
    end if;
    if exists (select 1 from jsonb_each(v_linha) where jsonb_typeof(value) <> 'string')
       or btrim(v_linha->>'docente') = '' or btrim(v_linha->>'ies') = '' or btrim(v_linha->>'uc') = ''
       or v_linha->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       or v_linha->>'semestre' !~ '^[0-9]{4}\.[0-9]+$' then
      raise exception 'Docente, e-mail, IES, UC ou semestre inválido na referência.';
    end if;
    if v_linha ? 'lattes' and v_linha->>'lattes' !~* '^https?://[^[:space:]]+$' then
      raise exception 'Link Lattes inválido na referência.';
    end if;
    v_data := v_linha->>'data_desligamento';
    if v_data is not null then
      if v_data !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Data de desligamento inválida na referência.';
      end if;
      if v_data::date not between date '1900-01-01' and date '2199-12-31' then
        raise exception 'Data de desligamento fora do intervalo permitido.';
      end if;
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
