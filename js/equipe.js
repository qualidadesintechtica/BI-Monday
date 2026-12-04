(function(){
  'use strict';
  const C=window.BIEquipeCore,A=window.BIAtuacaoCore,B=window.BIEquipeBanco,$=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cell=v=>esc(C.present(v)?v:'—'),date=v=>v?v.split('-').reverse().join('/'):'—';
  const rating=v=>v===null||v===undefined?'Não informada':Number(v).toLocaleString('pt-BR',{maximumFractionDigits:4});
  const matchLabels={reconhecido:'Reconhecido automaticamente','sem-cadastro':'Sem cadastro correspondente',ambiguo:'Mais de um cadastro com este nome'};
  const state={rows:[],source:null,responses:[],evaluated:[],planEvaluated:[],enriched:[],published:[],catalog:[],sourceReady:false,loaded:false,pending:null,syncPending:null,lastAttempt:0,bound:false,tab:'cadastro',page:1,size:25,workbook:null,preview:null,file:null,saving:false,uc20261:[],manual:new Map(),manualReady:false,reference:null,csv:null};
  const freshness=15*60*1000;
  function message(id,text,error=false){$(id).textContent=text;$(id).dataset.error=String(error);}
  function failure(error,source=false){
    if(['42P01','PGRST205','PGRST202','42883'].includes(error?.code))return source?'Instale docs/27_ATUACAO_VALIDADORES_MONDAY.sql no Supabase para carregar as avaliações.':'Instale docs/26_BANCO_VALIDADORES_EQUIPE.sql no Supabase para carregar o cadastro.';
    if(error?.code==='42501')return 'A sessão não tem acesso. Entre com seu e-mail institucional.';
    return error?.message||'Não foi possível carregar os dados. Tente novamente.';
  }
  const filterKeys = [...B.filterFields,'status','tempo'];
  function filters(){
    return {search:$('eqSearch').value,...Object.fromEntries(filterKeys.map(key=>[key,$('eqFilter_'+key).value]))};
  }
  function usesPublished(){
    return state.published.length>0&&$('eqBankSource').value!=='cadastro';
  }
  function bankRows(){
    return usesPublished()?state.published:state.enriched;
  }
  function populate(){
    const rows=usesPublished()?state.published:[...state.enriched,...state.catalog];
    for(const key of B.filterFields){
      const el=$('eqFilter_'+key), selected=C.norm(el.value), options=B.options(rows,key);
      const all=key.startsWith('avaliacao')?'Todas':'Todos';
      el.innerHTML=`<option value="">${all}</option>`+options.map(value=>`<option value="${esc(value)}">${esc(value)}</option>`).join('');
      el.value=options.find(value=>C.norm(value)===selected)||'';
    }
  }
  async function readManual(){
    const notes=new Map();
    for(let start=0;;start+=1000){
      const {data,error}=await window.biSupabase.from('bi_professores_notas_manuais')
        .select('vinculo_id,nota').order('vinculo_id').range(start,start+999);
      if(error)throw error;
      for(const note of data||[]) notes.set(String(note.vinculo_id),note);
      if((data||[]).length<1000)break;
    }
    state.manual=notes;state.manualReady=true;
  }
  async function saveManual(id,raw,button){
    const nota=String(raw||'').trim().replace(',','.');
    if(nota && (!/^\d+(?:\.\d{1,2})?$/.test(nota)||Number(nota)>10)){alert('Informe uma nota de 0 a 10, com até duas casas decimais, ou deixe vazio.');return;}
    button.disabled=true;try{
      const {error}=await window.biSupabase.rpc('bi_professores_salvar_nota',{p_vinculo_id:Number(id),p_nota:nota?Number(nota):null});
      if(error)throw error;await readManual();render();message('eqMessage','Nota manual salva com histórico de alteração.');
    }catch(e){message('eqMessage','Não foi possível salvar a nota: '+failure(e),true);button.disabled=false;}
  }
  // A view de classificação NQ pode conter uma projeção anterior do campo UC.
  // O vínculo é a chave estável; a view oficial do Banco fornece a UC atualizada.
  async function mergeCurrentUC(rows){
    const official=[];let offset=0;
    while(true){
      const {data,error}=await window.biSupabase.from('bi_validadores_banco')
        .select('vinculo_id,semestre,uc,avaliacao,comentarios').order('vinculo_id').range(offset,offset+999);
      if(error)throw error;
      const batch=data||[];official.push(...batch);
      if(batch.length<1000)break;
      offset+=1000;
    }
    const byLink=new Map(official.map(r=>[String(r.vinculo_id),r]));
    return rows.map(row=>{
      const source=byLink.get(String(row.vinculo_id));
      if(!source||String(source.semestre||'').trim()!==String(row.semestre||'').trim())return row;
      return {...row,uc:source.uc,avaliacao:source.avaliacao??row.avaliacao,comentarios:source.comentarios??row.comentarios};
    });
  }
  async function readCadastro(warnings){
    const rows=[];
    for(let start=0;;start+=1000){
      const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
      try{
        const {data,error}=await window.biSupabase.from('vw_banco_professores_nq').select('*')
          .order('email').order('vinculo_id').range(start,start+999).abortSignal(controller.signal);
        if(error)throw error;
        const batch=data||[];
        rows.push(...batch);
        if(batch.length<1000)break;
      }finally{clearTimeout(timer);}
    }
    try{state.rows=await mergeCurrentUC(rows);}
    catch(error){
      state.rows=rows;
      warnings.push('Consulta às UCs da fonte oficial indisponível. '+failure(error));
    }
  }
  async function readUC20261(){
    const all=[];let offset=0;while(true){const {data,error}=await window.biSupabase.from('bi_professores_uc_20261').select('*').order('uc').range(offset,offset+999);if(error)throw error;all.push(...(data||[]));if((data||[]).length<1000)break;offset+=1000;}state.uc20261=all;
  }
  async function readReference(){
    const {data,error}=await window.biSupabase.from('bi_professores_referencia')
      .select('versao,registros,arquivo').eq('id',true).single();
    if(error)throw error;
    state.reference=data;
    $('eqReferenceInfo').textContent=data.arquivo?`Última referência publicada: ${data.arquivo}`:'Nenhuma referência publicada.';
  }
  function catalogRows(){
    const known=new Set(state.enriched.filter(r=>r.semestre==='2026.1'&&C.present(r.docente)).map(r=>C.norm(r.uc)));
    return state.uc20261.filter(r=>!known.has(C.norm(r.uc))).map(r=>({
      docente:'Revisor não identificado',uc:r.uc,semestre:'2026.1',origens:[],
      _catalog20261:true,_conteudista:r.docente_conteudista||'',atuacoes:[]
    }));
  }
  function reconcile(){
    state.evaluated=A.recognize(state.responses,state.rows);
    const records=state.reference?.registros||[];
    state.enriched=B.expandRows(A.attach(state.rows,state.evaluated),B.indexReference(records));
    const plan=B.publishedRows(records,state.enriched);
    state.planEvaluated=A.recognize(state.responses,plan);
    state.published=A.attach(plan,state.planEvaluated).map(row=>({
      ...row, atuacoes:row.atuacoes.filter(item=>A.norm(item.revisor)===A.norm(row.docente))
    }));
    state.catalog=catalogRows();
    $('eqBankSourceLabel').hidden=!state.published.length;
    populate();
  }
  function sourceInfo(){
    if(!state.sourceReady){$('eqSourceInfo').textContent='Avaliações indisponíveis';return;}
    if(!state.source){$('eqSourceInfo').textContent='Nenhuma leitura de avaliações salva';return;}
    const d=new Date(state.source.verificado_em||state.source.atualizado_em);
    const when=Number.isFinite(d.getTime())?d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'data não informada';
    $('eqSourceInfo').textContent=`${state.source.fonte==='monday'?'Monday':'Exportação Excel'} · ${state.responses.length} avaliação(ões) · conferida em ${when}`;
  }
  function comments(items){return items.map(r=>`<div class="eq-response"><strong>${cell(r.avaliador)}</strong> · P1: ${rating(r.media_p1)}<div>${C.present(r.comentarios)?cell(r.comentarios):'Sem comentário'}</div></div>`).join('');}
  function criteria(r){return '<details><summary>Ver seis critérios</summary><ol>'+r.criterios.map((n,i)=>`<li>${cell(A.headers['c'+(i+1)])} <strong>${rating(n)}</strong></li>`).join('')+'</ol></details>';}
  function sourceLink(r){return r.monday_item_id?`<a href="https://anima-educacao.monday.com/boards/${A.BOARD}/pulses/${encodeURIComponent(r.monday_item_id)}" target="_blank" rel="noopener noreferrer">Abrir avaliação</a>`:`Exportação Excel · resposta ${cell(r.nome_item)}`;}
  function evaluationRows(f, rows){
    const query=C.norm(f.search), hasFilters=filterKeys.some(key=>f[key]);
    const profiles=new Map();
    for(const row of rows){
      const email=C.email(row.email);
      const fields=[row.docente,row.email,row.ies,row.uc,row.formacao,row.titulacao,row.semestre,...row.origens];
      profiles.set(email,(profiles.get(email)||'')+' '+fields.join(' '));
    }
    return (usesPublished()?state.planEvaluated:state.evaluated).filter(row=>{
      if($('eqMatch').value&&row.reconhecimento!==$('eqMatch').value)return false;
      if(hasFilters&&(!row.email||!profiles.has(row.email)))return false;
      const searchable=[row.revisor,row.docente,row.avaliador,row.comentarios,profiles.get(row.email)];
      return !query||C.norm(searchable.join(' ')).includes(query);
    });
  }

  function bankRow(row, reference){
    const status=B.status(row,reference), elapsed=C.calendarElapsed(row,reference);
    const note=state.manual.get(String(row.vinculo_id))?.nota;
    const lattes=C.safeURL(row.lattes);
    const canEdit=state.manualReady&&row.semestre==='2026.2'&&
      state.sourceReady&&!row.atuacoes.length&&/^\d+$/.test(String(row.vinculo_id));
    const manual=canEdit?`<div class="eq-manual"><label>${row._sharedNote?"Nota do vínculo agrupado":"Nota manual"} (0–10)<input type="number" min="0" max="10" step="0.01" value="${esc(note??'')}"></label> <button type="button" data-eq-save="${esc(row.vinculo_id)}">Salvar</button></div>`:
      note!=null?`<div class="eq-muted">${row._sharedNote?'Nota do vínculo agrupado':'Nota manual'} · ${rating(note)}</div>`:'';
    const duration=elapsed?
      `<span title="${elapsed.totalDays} dias corridos">${elapsed.years} ${elapsed.years===1?'ano':'anos'}, ${elapsed.months} ${elapsed.months===1?'mês':'meses'} e ${elapsed.days} ${elapsed.days===1?'dia':'dias'}</span>`:
      row.data_desligamento>reference?'Agendado':'—';
    const feedback=B.unique([row.comentarios,...(row._reference?.comentarios||[])]);
    const details=row.atuacoes.length?`<details><summary>Comentários da atuação (Monday)</summary>${comments(row.atuacoes)}</details>`:'';
    const data=[
      `<strong>${cell(row.docente)}</strong>`+(row._catalog20261?`<div class="eq-muted">Catálogo Monday${row._conteudista?` · Conteudista: ${cell(row._conteudista)}`:''}</div>`:''),
      cell(row.uc),cell(row.semestre),cell(row.ies),cell(row.origens.join(' · ')),
      `<span class="eq-badge ${status}">${B.statusLabels[status]}</span>`,
      cell(row.data_desligamento?date(row.data_desligamento):''),duration,
      cell(row.email),cell(B.values(row,'formacao').join(' · ')),cell(B.values(row,'titulacao').join(' · ')),
      lattes?`<a href="${esc(lattes)}" target="_blank" rel="noopener noreferrer">Abrir Lattes</a>`:'—',
      B.values(row,'avaliacao').map(cell).join('<br>')+manual,
      B.values(row,'avaliacao_qualidade').map(cell).join('<br>'),
      (feedback.map(value=>`<div class="eq-response">${cell(value)}</div>`).join('')||'—')+details
    ];
    return '<tr>'+data.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
  }

  function render(){
    sourceInfo();
    const f=state.tab==='importar'?{}:filters(), reference=C.today(), published=usesPublished();
    const base=bankRows();
    const rows=B.filter(base,f,reference), catalog=published?[]:B.filter(state.catalog,f,reference);
    const evaluations=state.tab==='avaliacao'?evaluationRows(f,B.filter(base,{...f,search:''},reference)):[];
    const list=state.tab==='avaliacao'?evaluations:[...rows,...catalog];
    const pages=Math.max(1,Math.ceil(list.length/state.size));
    state.page=Math.max(1,Math.min(state.page,pages));
    $('eqSyncMonday').disabled=!state.sourceReady||!!state.syncPending;
    const stats=B.bankStats(rows,reference);
    for(const [id,value] of Object.entries({eqPeople:stats.people,eqLinks:stats.links,eqActive:stats.active,eqDeparted:stats.departed}))$(id).textContent=value.toLocaleString('pt-BR');
    const repeats=stats.sourceCount-rows.length;
    $('eqBankInfo').textContent=published?
      `${state.reference.arquivo||'Planilha publicada'} · ${stats.sourceCount} linhas no recorte · ${rows.length} registros${repeats?` · ${repeats} repetições consolidadas`:''}`:
      'Fonte dos indicadores e da tabela: cadastro do BI.';
    $('eqBankDescription').textContent=published?
      'Vínculos com UC e semestre preenchidos entram no total de vínculos. Situações de vínculo em branco aparecem como “Não informado”.':
      'UCs do catálogo Monday sem vínculo cadastrado aparecem com “Revisor não identificado”.';
    const recognized=new Set(evaluations.filter(r=>r.email).map(r=>r.email)).size;
    $('eqCount').textContent=state.tab==='avaliacao'?`${evaluations.length} avaliação(ões) · ${recognized} docente(s) reconhecido(s) · ${evaluations.filter(r=>!r.email).length} sem vínculo automático`:
      `${stats.people} docente(s) · ${stats.links} vínculo(s) de UC e semestre${stats.missingUC?` · ${stats.missingUC} registro(s) sem UC ou semestre`:''}${catalog.length?` · ${catalog.length} UC(s) sem revisor identificado`:''}`;
    const visible=list.slice((state.page-1)*state.size,state.page*state.size);
    if(state.tab==='cadastro'){
      $('eqBody').innerHTML=visible.map(row=>bankRow(row,reference)).join('')||'<tr><td colspan="15">Nenhum vínculo encontrado. Ajuste os filtros ou importe o cadastro.</td></tr>';
      $('eqBody').querySelectorAll('[data-eq-save]').forEach(button=>button.addEventListener('click',()=>{
        const id=button.dataset.eqSave;
        saveManual(id,button.closest('.eq-manual').querySelector('input').value,button);
      }));
    }
    if(state.tab==='avaliacao')$('eqEvaluationBody').innerHTML=visible.map(r=>`<tr><td>${cell(r.revisor)}</td><td><span class="eq-badge ${r.reconhecimento==='reconhecido'?'ativo':'agendado'}">${matchLabels[r.reconhecimento]}</span>${r.email?`<div>${cell(r.docente)}<br>${cell(r.email)}</div>`:''}</td><td>${cell(r.avaliador)}</td><td>${rating(r.media_p1)}</td><td>${rating(r.avaliacao_geral)}</td><td>${rating(r.recomendacao)}</td><td>${criteria(r)}</td><td>${cell(r.comentarios)}</td><td>${sourceLink(r)}</td></tr>`).join('')||`<tr><td colspan="9">${state.sourceReady?'Nenhuma avaliação encontrada. Ajuste os filtros ou atualize a fonte.':'Avaliações indisponíveis. Confira a mensagem acima.'}</td></tr>`;
    $('eqPageInfo').textContent=`Página ${state.page} de ${pages}`;$('eqPrev').disabled=state.page<=1;$('eqNext').disabled=state.page>=pages;$('eqPager').hidden=state.tab==='importar';
  }
  function tab(name){
    state.tab=name;state.page=1;document.querySelectorAll('[data-eq-tab]').forEach(b=>{const on=b.dataset.eqTab===name;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1;});
    document.querySelectorAll('[data-eq-panel]').forEach(p=>p.hidden=p.dataset.eqPanel!==name);$('eqFilters').hidden=name==='importar';$('eqCount').hidden=name==='importar';$('eqMatchLabel').hidden=name!=='avaliacao';render();
  }
  async function readEvaluations(){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const {data,error}=await window.biSupabase.from('bi_atuacao_estado').select('*').eq('id',1).abortSignal(controller.signal).maybeSingle();if(error)throw error;
      state.source=data||null;state.responses=data?.respostas||[];state.sourceReady=true;
    }finally{clearTimeout(timer);}
  }
  async function syncEvaluations(force=false){
    if(state.syncPending)return state.syncPending;
    if(!state.sourceReady)return;
    const last=state.source?.fonte==='monday'?Date.parse(state.source.verificado_em):0;
    if(!force&&(Date.now()-state.lastAttempt<freshness||Date.now()-last<freshness))return;
    state.lastAttempt=Date.now();$('eqSyncMonday').disabled=true;message('eqMondayMessage','Atualizando avaliações da Monday…');
    state.syncPending=(async()=>{
      const {data,error}=await window.biSupabase.functions.invoke('sync-atuacao-validadores',{body:{},timeout:120000});
      if(error){let detail;try{detail=await error.context?.json();}catch{}throw new Error(detail?.error||'Não foi possível acessar sync-atuacao-validadores. Confira a implantação da função e MONDAY_API_TOKEN.');}
      if(data?.error)throw new Error(data.error);
      await readEvaluations();reconcile();render();message('eqMondayMessage',`Monday atualizada: ${state.responses.length} avaliação(ões). Os nomes foram reconhecidos automaticamente.`);
    })().catch(error=>{message('eqMondayMessage',failure(error,true)+(state.source?' A última leitura salva continua disponível.':''),true);})
      .finally(()=>{state.syncPending=null;$('eqSyncMonday').disabled=false;});
    return state.syncPending;
  }
  async function load(force=false,{skipSync=false}={}){
    bind();if(state.pending)return state.pending;
    if(state.loaded&&!force){render();if(!skipSync)await syncEvaluations();return;}
    message('eqMessage','Carregando o Banco de Professores…');$('eqReload').disabled=true;
    state.pending=(async()=>{
      const warnings=[];
      await Promise.all([
        readCadastro(warnings).catch(error=>{
          state.rows=[];
          warnings.push('Cadastro do BI indisponível. '+failure(error));
        }),
        readManual().catch(error=>{
          state.manualReady=false;
          warnings.push('Notas manuais indisponíveis. '+failure(error));
        }),
        readUC20261().catch(error=>{
          state.uc20261=[];
          warnings.push('Catálogo de 2026.1 indisponível. '+failure(error));
        }),
        readEvaluations().then(()=>message('eqMondayMessage','')).catch(error=>{
          state.sourceReady=false;
          message('eqMondayMessage',failure(error,true),true);
        }),
        readReference().catch(error=>{
          state.reference=null;
          $('eqReferenceInfo').textContent=['42P01','PGRST205','PGRST204'].includes(error?.code)?
            'Para publicar a referência, aplique docs/29_BANCO_PROFESSORES_REFERENCIA.sql no Supabase.':
            'A referência está indisponível. '+failure(error);
        })
      ]);
      state.loaded=true;
      reconcile();
      if(state.file)preview();
      render();
      message('eqMessage',warnings.join('\n')||(state.rows.length||state.published.length?'Banco atualizado.':'Banco vazio. Importe uma planilha.'),!!warnings.length);
    })().catch(error=>{state.loaded=false;state.rows=[];state.uc20261=[];reconcile();render();message('eqMessage',failure(error),true);throw error;}).finally(()=>{state.pending=null;$('eqReload').disabled=false;});
    await state.pending;if(!skipSync)await syncEvaluations();
  }
  function preview(){
    state.preview=null;$('eqCommit').disabled=true;$('eqPreview').innerHTML='';$('eqImportSummary').textContent='';$('eqImportErrors').textContent='';
    $('eqPreviewNote').textContent='';
    if(state.csv&&$('eqMode').value==='referencia'){
      try{previewReference(state.csv);}catch(error){message('eqImportErrors',error.message,true);}
      return;
    }
    if(!state.workbook)return;
    try{
      const sheet=state.workbook.Sheets[$('eqSheet').value],matrix=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:true,blankrows:true});
      const origin=window.XLSX.utils.decode_range(sheet['!ref']||'A1').s;
      for(const [address,c] of Object.entries(sheet))if(c?.t==='e'){const p=window.XLSX.utils.decode_cell(address),i=p.r-origin.r,j=p.c-origin.c;if(matrix[i])matrix[i][j]=c.w||'#ERRO';}
      if($('eqMode').value==='referencia'){previewReference(matrix,!!state.workbook.Workbook?.WBProps?.date1904);return;}
      const atuacao=$('eqMode').value==='atuacao';
      const result=atuacao?A.parseExcel(matrix):C.parseRows(matrix,$('eqMode').value,!!state.workbook.Workbook?.WBProps?.date1904,state.rows);
      state.preview={...result,version:state.source?.versao??null};
      $('eqImportSummary').textContent=`${result.rows.length} registro(s) · ${result.people} docente(s) · ${result.skipped.length} linha(s) ignorada(s) · ${result.errors.length} erro(s).`;
      message('eqImportErrors',result.errors.map(x=>`Linha ${x.line}: ${x.message}`).join('\n'),!!result.errors.length);
      const titles=atuacao?['Revisor avaliado','Gestor / avaliador','Média P1','Comentário','Reconhecimento']:['Docente','E-mail','IES','UC','Semestre','Desligamento'];
      const values=atuacao?A.recognize(result.rows,state.rows).map(r=>[r.revisor,r.avaliador,rating(r.media_p1),r.comentarios,matchLabels[r.reconhecimento]]):result.rows.map(r=>[r.docente,r.email,r.ies,r.uc,r.semestre,date(r.data_desligamento)]);
      $('eqPreview').innerHTML='<table class="data-table eq-preview-table"><thead><tr>'+titles.map(t=>`<th>${t}</th>`).join('')+'</tr></thead><tbody>'+values.slice(0,50).map(r=>'<tr>'+r.map(v=>`<td>${cell(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';
      $('eqPreviewNote').textContent=[result.rows.length>50?'Prévia das primeiras 50 linhas. Todos os registros válidos serão importados.':'',result.skipped.length?`Linhas ignoradas (${atuacao?'rodapé de totais':$('eqMode').value==='cadastro'?'duplicadas idênticas':'datas vazias'}): ${result.skipped.join(', ')}.`:'',atuacao?'As avaliações gerais serão vinculadas automaticamente ao cadastro pelo nome.':''].filter(Boolean).join(' ');
      $('eqCommit').disabled=!!result.errors.length||!result.rows.length||state.saving||(atuacao&&!state.sourceReady);
      if(atuacao&&!state.sourceReady)message('eqImportErrors','Carregue as avaliações primeiro. Confira a instalação do SQL 27 e clique em Atualizar banco.',true);
    }catch(error){message('eqImportErrors',error.message,true);}
  }
  function previewReference(matrix,date1904=false){
    const result=B.parseReference(matrix,date1904);
    state.preview={...result,errors:[],version:state.reference?.versao};
    const plan=B.publishedRows(result.rows,[]);
    const stats=B.bankStats(plan);
    $('eqImportSummary').textContent=`${result.rows.length} linhas válidas · ${stats.people} docentes · ${stats.links} vínculos de UC e semestre · ${result.skipped.length} linhas ignoradas.`;
    const titles=['Docente','IES','UC','Semestre','Origem','Data de desligamento','Avaliação NQ','Avaliação de Qualidade'];
    const shown=result.rows.slice(0,50).map(row=>{
      const values=[row.docente,row.ies,row.uc,row.semestre,row.origem,date(row.data_desligamento),row.avaliacao,row.avaliacao_qualidade];
      return '<tr>'+values.map(value=>'<td>'+cell(value)+'</td>').join('')+'</tr>';
    });
    $('eqPreview').innerHTML='<table class="data-table eq-preview-table"><thead><tr>'+titles.map(title=>'<th>'+title+'</th>').join('')+'</tr></thead><tbody>'+shown.join('')+'</tbody></table>';
    $('eqPreviewNote').textContent=[
      result.rows.length>50?'Prévia das primeiras 50 linhas válidas.':'',
      stats.missingUC?`${stats.missingUC} registro(s) sem UC ou semestre serão exibidos na tabela.`:'',
      result.rows.length>plan.length?`${result.rows.length-plan.length} repetições serão consolidadas.`:'',
      result.skipped.length?'Linhas ignoradas por identificação inválida: '+result.skipped.join(', ')+'.':'',
      result.invalidDates.length?'Datas de desligamento inválidas nas linhas '+result.invalidDates.join(', ')+'. Esses registros serão publicados com a data em branco.':'',
      state.reference?.arquivo?'Ao confirmar, esta planilha passa a ser a referência publicada.':''
    ].filter(Boolean).join(' ');
    $('eqCommit').disabled=state.saving||!state.reference;
  }
  function modeNote(){
    const notes={
      referencia:'A planilha publicada passa a alimentar a tabela e os indicadores do Banco de Professores.',
      cadastro:'Use a estrutura do cadastro completo. Campos vazios preservam avaliações e datas existentes.',
      desligamentos:'Inclua E-MAIL INSTITUCIONAL e DATA DE DESLIGAMENTO. Informe a IES para atualizar só aquela instituição. Datas vazias são ignoradas.',
      atuacao:'Use a exportação completa de Avaliação da Atuação na Validação. A importação substitui a última leitura das avaliações e preserva o histórico.'
    };
    const mode=$('eqMode').value;
    $('eqModeNote').textContent=notes[mode];
    $('eqReferenceInfo').hidden=mode!=='referencia';
  }
  async function openFile(){
    const file=$('eqFile').files?.[0]||null;
    const useReferenceCsv=()=>!!file&&/\.csv$/i.test(file.name)&&$('eqMode').value==='referencia';
    const csv=useReferenceCsv();
    state.workbook=null;state.csv=null;state.preview=null;state.file=file;
    $('eqSheet').innerHTML='<option value="">Selecione um arquivo</option>';
    $('eqSheetLabel').hidden=csv;
    preview();
    if(!file)return;
    try{
      if(file.size>10*1024*1024)throw new Error('Use um arquivo de até 10 MB.');
      const bytes=await file.arrayBuffer();
      if(file!==state.file||csv!==useReferenceCsv())return;
      if(csv){state.csv=B.csvMatrix(bytes);preview();return;}
      await window.biCarregarRecurso('excel');
      if(file!==state.file||useReferenceCsv())return;
      state.workbook=window.XLSX.read(bytes,{type:'array',cellDates:false});
      const names=state.workbook.SheetNames;
      if(!names?.length)throw new Error('A planilha não contém abas.');
      $('eqSheet').innerHTML=names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');
      $('eqSheet').value=names.find(n=>C.norm(n)==='banco')||names[0];
      preview();
    }catch(error){if(file===state.file)message('eqImportErrors',error.message,true);}
  }
  function lockImport(on){
    state.saving=on;
    for(const id of ['eqFile','eqMode','eqSheet'])$(id).disabled=on;
    const mode=$('eqMode').value;
    $('eqCommit').disabled=on||!state.preview||!!state.preview.errors.length||
      (mode==='referencia'&&!state.reference)||(mode==='atuacao'&&!state.sourceReady);
  }
  async function commit(){
    if($('eqCommit').disabled||state.saving||!state.preview?.rows.length||state.preview.errors.length)return;
    lockImport(true);
    const mode=$('eqMode').value, atuacao=mode==='atuacao', reference=mode==='referencia';
    let saved=false;
    try{
      message('eqImportErrors','');$('eqImportSummary').textContent='Salvando a importação…';
      const base={p_arquivo:state.file.name};
      const args=reference?{...base,p_registros:state.preview.rows,p_versao:state.preview.version}:
        atuacao?{...base,p_respostas:state.preview.rows,p_fonte:'excel',p_versao_esperada:state.preview.version}:
          {...base,p_linhas:state.preview.rows,p_modo:mode};
      const rpc=reference?'bi_professores_publicar_referencia':atuacao?'bi_atuacao_publicar':'bi_validadores_importar';
      const {data,error}=await window.biSupabase.rpc(rpc,args);if(error)throw error;
      saved=true;
      if(reference)$('eqBankSource').value='planilha';
      state.preview=null;state.file=null;state.csv=null;state.workbook=null;
      $('eqFile').value='';$('eqSheet').innerHTML='<option value="">Selecione um arquivo</option>';$('eqSheetLabel').hidden=false;
      state.lastAttempt=Date.now();await load(true,{skipSync:true});
      $('eqImportSummary').textContent=reference?'Referência publicada com '+data+' linhas válidas.':
        atuacao?'Importação salva: '+data.registros+' avaliações. Correspondências por nome atualizadas automaticamente.':
          'Importação salva: '+data.docentes+' docentes, '+data.registros_processados+' registros e '+data.vinculos_atingidos+' vínculos atingidos.';
      $('eqPreview').innerHTML='';$('eqPreviewNote').textContent='';
    }catch(error){
      const needsMigration=reference&&error.message==='Linha da referência inválida.'&&state.preview?.rows.some(row=>row.data_desligamento||row.titulacao||row.lattes);
      const detail=needsMigration?'Aplique docs/31_BANCO_PROFESSORES_FORMACAO.sql no Supabase antes de importar a planilha.':failure(error,atuacao);
      message('eqImportErrors',(saved?'A importação foi salva. Clique em Atualizar banco para repetir a leitura. ':'')+detail,true);
    }finally{lockImport(false);}
  }
  function bind(){
    if(state.bound)return;state.bound=true;
    document.querySelectorAll('[data-eq-tab]').forEach(b=>{b.addEventListener('click',()=>tab(b.dataset.eqTab));b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const bs=[...document.querySelectorAll('[data-eq-tab]')],i=bs.indexOf(b),j=e.key==='Home'?0:e.key==='End'?bs.length-1:(i+(e.key==='ArrowRight'?1:-1)+bs.length)%bs.length;tab(bs[j].dataset.eqTab);bs[j].focus();});});
    $('eqReload').addEventListener('click',()=>load(true).catch(()=>{}));$('eqSyncMonday').addEventListener('click',()=>syncEvaluations(true));
    $('eqBankSource').addEventListener('change',()=>{state.page=1;populate();render();});
    const update=()=>{state.page=1;render();};$('eqSearch').addEventListener('input',update);document.querySelectorAll('#eqFilters select').forEach(el=>el.addEventListener('change',update));
    $('eqReset').addEventListener('click',()=>{$('eqSearch').value='';document.querySelectorAll('#eqFilters select').forEach(el=>el.value='');update();});
    $('eqPrev').addEventListener('click',()=>{state.page--;render();});$('eqNext').addEventListener('click',()=>{state.page++;render();});
    $('eqFile').addEventListener('change',openFile);$('eqSheet').addEventListener('change',preview);$('eqMode').addEventListener('change',()=>{modeNote();openFile();});modeNote();$('eqCommit').addEventListener('click',commit);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.loaded){render();syncEvaluations();}});
    setInterval(()=>{if(state.loaded&&!document.hidden&&$('viewEquipe').classList.contains('active')){render();syncEvaluations();}},60000);
  }
  window.atualizarEquipeValidadores=load;
})();
