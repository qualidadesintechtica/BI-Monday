BEGIN;
CREATE OR REPLACE FUNCTION public.nq_priorizacao_documental(p_data date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT COALESCE((public.nq_priorizacao_acesso_estado()->>'pode_consultar_geral')::boolean,false) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT a.conteudo FROM nq_acessos_privado.priorizacao_carga_documental a JOIN public.nq_priorizacao_lotes l ON l.id=a.lote_id WHERE l.data_priorizacao=p_data AND l.status='Publicado' AND l.publicado_em IS NOT NULL ORDER BY l.id DESC LIMIT 1),'{}'::jsonb);
END; $$;
CREATE OR REPLACE FUNCTION public.nq_priorizacao_metas_consulta(p_data date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT COALESCE((public.nq_priorizacao_acesso_estado()->>'pode_consultar_geral')::boolean,false) THEN RAISE EXCEPTION 'Acesso negado' USING ERRCODE='42501'; END IF;
 RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('professor_nome',m.professor_nome,'professor_email',m.professor_email,'capacidade_diaria',m.capacidade_diaria) ORDER BY m.professor_nome),'[]'::jsonb) FROM public.nq_priorizacao_metas m WHERE m.ativo AND m.vigencia_inicio<=p_data AND (m.vigencia_fim IS NULL OR m.vigencia_fim>=p_data));
END; $$;
REVOKE ALL ON FUNCTION public.nq_priorizacao_documental(date),public.nq_priorizacao_metas_consulta(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.nq_priorizacao_documental(date),public.nq_priorizacao_metas_consulta(date) TO authenticated;
COMMIT;
