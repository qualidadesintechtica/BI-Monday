BEGIN;
CREATE TABLE IF NOT EXISTS nq_acessos_privado.priorizacao_capacidade_dia (
 data_priorizacao date NOT NULL, professor_email text NOT NULL, capacidade integer NOT NULL CHECK(capacidade BETWEEN 1 AND 10), alterado_por uuid NOT NULL, alterado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(data_priorizacao,professor_email));
ALTER TABLE nq_acessos_privado.priorizacao_capacidade_dia ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nq_acessos_privado.priorizacao_capacidade_dia FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.nq_priorizacao_capacidade_dia(p_data date,p_capacidade integer,p_escopo text,p_alvo text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF NOT COALESCE((public.nq_priorizacao_acesso_estado()->>'pode_configurar_metas')::boolean,false) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 IF p_data IS DISTINCT FROM (now() AT TIME ZONE 'America/Bahia')::date OR p_capacidade IS NULL OR p_capacidade NOT BETWEEN 1 AND 10 OR p_escopo IS NULL OR p_escopo NOT IN ('todos','gestor','individual') THEN RAISE EXCEPTION 'Configuração inválida'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('nq_priorizacao:publicacao',0));
 INSERT INTO nq_acessos_privado.priorizacao_capacidade_dia(data_priorizacao,professor_email,capacidade,alterado_por)
 SELECT DISTINCT p_data,m.professor_chave,p_capacidade,auth.uid() FROM public.nq_priorizacao_metas m WHERE m.ativo AND m.vigencia_inicio<=p_data AND (m.vigencia_fim IS NULL OR m.vigencia_fim>=p_data) AND (p_escopo='todos' OR (p_escopo='individual' AND m.professor_chave=p_alvo) OR (p_escopo='gestor' AND EXISTS (SELECT 1 FROM nq_acessos_privado.vw_priorizacao_candidatos c WHERE c.professor_email=m.professor_chave AND c.gestor_nome=p_alvo)))
 ON CONFLICT(data_priorizacao,professor_email) DO UPDATE SET capacidade=excluded.capacidade,alterado_por=excluded.alterado_por,alterado_em=now();
 GET DIAGNOSTICS n=ROW_COUNT; IF n=0 THEN RAISE EXCEPTION 'Nenhum revisor localizado'; END IF; RETURN n;
END; $$;
DO $patch$ BEGIN EXECUTE format($definition$CREATE OR REPLACE FUNCTION nq_acessos_privado.priorizacao_capacidade_disponivel(%s) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE e text:=lower(btrim($1)); mid bigint; cap integer; total integer; disp integer;
BEGIN
 IF e IS NULL OR e='' OR $2 IS NULL THEN RAISE EXCEPTION 'Parâmetros inválidos'; END IF;
 SELECT m.id,m.capacidade_diaria INTO mid,cap FROM public.nq_priorizacao_metas m WHERE m.professor_chave=e AND m.ativo AND m.vigencia_inicio<=$2 AND (m.vigencia_fim IS NULL OR m.vigencia_fim>=$2);
 SELECT count(*) INTO total FROM public.nq_priorizacao_diaria d JOIN public.nq_priorizacao_lotes l ON l.id=d.lote_id WHERE lower(btrim(d.professor_email))=e AND d.data_priorizacao=$2 AND l.status='Publicado' AND l.publicado_em IS NOT NULL;
 IF mid IS NOT NULL THEN cap:=COALESCE((SELECT x.capacidade FROM nq_acessos_privado.priorizacao_capacidade_dia x WHERE x.data_priorizacao=$2 AND x.professor_email=e),cap); END IF;
 disp:=greatest(coalesce(cap,0)-total,0);
 RETURN jsonb_build_object('professor_email',e,'data_priorizacao',$2,'meta_id',mid,'meta_configurada',mid IS NOT NULL,'capacidade_diaria',cap,'total_publicado',total,'capacidade_disponivel',disp,'pode_priorizar',disp>0,'situacao',CASE WHEN mid IS NULL THEN 'SEM META CONFIGURADA' WHEN total>cap THEN 'CAPACIDADE EXCEDIDA' WHEN disp=0 THEN 'CAPACIDADE ESGOTADA' ELSE 'CAPACIDADE DISPONIVEL' END);
END; $$;
$definition$, pg_get_function_arguments('nq_acessos_privado.priorizacao_capacidade_disponivel(text,date)'::regprocedure)); END $patch$;
CREATE OR REPLACE FUNCTION public.nq_priorizacao_metas_consulta(p_data date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT COALESCE((public.nq_priorizacao_acesso_estado()->>'pode_consultar_geral')::boolean,false) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('professor_nome',m.professor_nome,'professor_email',m.professor_email,'meta_permanente',m.capacidade_diaria)||nq_acessos_privado.priorizacao_capacidade_disponivel(m.professor_chave,p_data) ORDER BY m.professor_nome),'[]'::jsonb) FROM public.nq_priorizacao_metas m WHERE m.ativo AND m.vigencia_inicio<=p_data AND (m.vigencia_fim IS NULL OR m.vigencia_fim>=p_data));
END; $$;
REVOKE ALL ON FUNCTION public.nq_priorizacao_capacidade_dia(date,integer,text,text),public.nq_priorizacao_metas_consulta(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nq_priorizacao_capacidade_dia(date,integer,text,text),public.nq_priorizacao_metas_consulta(date) TO authenticated;
REVOKE ALL ON FUNCTION nq_acessos_privado.priorizacao_capacidade_disponivel(text,date) FROM PUBLIC,anon,authenticated;
COMMIT;
