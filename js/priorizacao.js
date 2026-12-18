(function(){'use strict';
const $=id=>document.getElementById('pr-'+id), today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bahia'}).format(new Date());
const ageKeys=['Dias na esteira','Dias na etapa atual','Conferência das datas'];
const ageTabs=[ 'Prioridades do dia','Histórico','Rascunho','Fila atual'];
const ageValue=v=>v==null||v===''||!Number.isInteger(Number(v))||Number(v)<0?null:Number(v);
const ageLevel=(v,check)=>v==null||check!=='OK'?'unknown':v>10?'high':v>5?'medium':'low';
const cols=['Gestor NQ','Revisor','Ordem','Origem','UC / Título','Unidade','Status','ID UA','Material','Compensação','Matriz de Oferta','Bloco','Semestre','Esteira','Tipo','Situação','Origem documental'];
const tabs=['Prioridades do dia','Fila','Conferência','Histórico','Metas','Rascunho','Fila atual','Produtividade','Cumprimento','Pendências'];let access={},sets={},indicatorSummary=null,draft=null,tab=tabs[0],busy=false,seq=0;
let dynamicOptions=null, configId=null, publishedId=null, dynamicDraft=null, formState=null, mode="integrada", previewMode="Prioridade", savedConfigKey=null;
const rpc=async(name,args={})=>{const {data,error}=await window.biSupabase.rpc('nq_priorizacao_'+name,args);if(error)throw Error(error.message);return data;};
const row=m=>({'Gestor NQ':m.gestor_nome,'Revisor':m.professor_nome||m.professor_original,'Ordem':m.ordem_prioridade??m.ordem_distribuicao,'Origem':m.origem_priorizacao,'UC / Título':m.titulo_uc,'Unidade':/UA(\d+)$/i.test(m.codigo_ua||'')?'UNIDADE '+m.codigo_ua.match(/UA(\d+)$/i)[1]:m.unidade_material,'Status':m.status_monday_original,'ID UA':m.codigo_ua||String(m.monday_item_id??''),'Material':m.categoria_material,'Compensação':m.compensacao_entre_matrizes===true?'Sim':m.compensacao_entre_matrizes===false?'Não':null,'Matriz de Oferta':m.matriz_oferta,'Bloco':m.bloco,'Semestre':m.semestre_oferta,'Esteira':m.esteira,'Tipo':m.tipo_avaliacao,'Dias na esteira':ageValue(m.dias_na_esteira),'Dias na etapa atual':ageValue(m.dias_na_etapa_atual),'Conferência das datas':m.conferencia_datas??null,'Situação':m.situacao_ciclo||m.situacao_priorizacao||m.destino,'Conceito final':m.conceito_final,'Entrega':m.data_avaliacao_hora,'Data':m.data_priorizacao,'Cumpriu após publicação':m.situacao_ciclo==='Entregue'&&m.data_avaliacao_hora&&m.publicado_em?Date.parse(m.data_avaliacao_hora)>=Date.parse(m.publicado_em):null});
const clean=v=>String(v??'').split('|').map(x=>x.trim()).filter(Boolean).sort((a,b)=>Number(a===a.toUpperCase())-Number(b===b.toUpperCase()))[0]||'';
function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);return n;}
function status(t){$('status').textContent=t;}
const metaKeys=['Revisor','E-mail','Meta permanente','Capacidade','Utilizada','Disponível'];
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function display(r){const x={...r};const names=new Map((sets.Metas||[]).map(m=>[norm(m['E-mail']),clean(m.Revisor)]));for(const k of ['Gestor NQ','Revisor'])x[k]=names.get(norm(x[k]))||clean(x[k]);if(/^\d{4}-\d{2}-\d{2}$/.test(x.Data))x.Data=x.Data.split('-').reverse().join('/');return x;}
function conference(rs){const map=new Map();return rs.reduce((out,r)=>{const id=norm(r['ID UA']);const key=id? id:null;const reason=[r['Situação'],r['Situação documental'],r.destino_importacao].filter(Boolean).join(' | ');if(key&&map.has(key)){const old=map.get(key);for(const [k,v] of Object.entries(r))if((old[k]==null||old[k]==='')&&v!=null&&v!=='')old[k]=v;old['Motivos']=[...new Set([old['Motivos'],reason].filter(Boolean))].join(' | ');old['Registros agrupados']++;}else{const x={...r,'Motivos':reason,'Registros agrupados':1};out.push(x);if(key)map.set(key,x);}return out;},[]);}
const indicatorTabs=['Produtividade','Cumprimento','Pendências'];
const indicatorKeys={Produtividade:['Data','Revisor','Meta','Priorizadas','Entregas','Validadas','Com ajustes','Cumprimento da meta (%)','Tempo médio (h)','Entregas antes da publicação'],Cumprimento:['Data','Revisor','Gestor NQ','Matriz de Oferta','Semestre','Bloco','Esteira','Tipo','Priorizadas','Entregas','No dia','Posteriormente','Pendentes','Em verificação','Encerradas sem entrega','Entregas antes da publicação','Cumprimento (%)'],Pendências:['Revisor','Gestor NQ','ID UA','UC / Título','Matriz de Oferta','Semestre','Bloco','Esteira','Tipo','Situação','Status atual Monday','Classificação','Sincronização','Última sincronização','Bloqueio preventivo','Ação recomendada','Primeira priorização','Última priorização','Dias pendentes','Reprogramações','Atenção']};
const classificationLabels={'PENDENCIA OPERACIONAL':'Pendência operacional','PENDENCIA DOCUMENTAL':'Pendência documental','AGUARDANDO AJUSTES':'Aguardando ajustes','AGUARDANDO LIBERACAO':'Aguardando liberação','DIVERGENCIA DE ETAPA':'Divergência de etapa','STATUS A CONFERIR':'Status a conferir','MATERIAL NAO LOCALIZADO':'Material não localizado'};
const syncLabels={'ATUALIZADA':'Atualizada','DESATUALIZADA':'Desatualizada','SEM SINCRONIZACAO':'Sem sincronização'};
const actionLabels={'ATUALIZAR SINCRONIZACAO':'Atualizar sincronização','AVALIAR ELEGIBILIDADE PARA PRIORIZACAO':'Avaliar elegibilidade','CONFERIR FORMULARIO DE AVALIACAO':'Conferir formulário de avaliação','AGUARDAR RETORNO DO MATERIAL':'Aguardar retorno do material','AGUARDAR LIBERACAO':'Aguardar liberação','CONFERIR TRANSICAO DO CICLO':'Conferir transição do ciclo','CONFERIR DADOS DA MONDAY':'Conferir dados da Monday'};
const indicatorCards=[['Pendências operacionais','total_pendencias_operacionais'],['Pendências documentais','total_pendencias_documentais'],['Aguardando ajustes','total_aguardando_ajustes'],['Aguardando liberação','total_aguardando_liberacao'],['Divergências de etapa','total_divergencias_etapa'],['Status a conferir','total_status_conferir'],['Sincronização desatualizada','total_sincronizacao_desatualizada'],['Bloqueios preventivos','total_bloqueados_priorizacao'],['Liberados pela classificação','total_liberados_classificacao']];
const localTime=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Bahia',dateStyle:'short',timeStyle:'short'}).format(d);};
function indicators(d){indicatorSummary=d;sets.Produtividade=d.produtividade.map(m=>({'Data':m.data_referencia,Revisor:m.professor_nome,Meta:m.meta_diaria,Priorizadas:m.total_priorizadas,Entregas:m.total_entregues,Validadas:m.entregues_validadas,'Com ajustes':m.entregues_com_ajustes,'Cumprimento da meta (%)':m.percentual_cumprimento_meta,'Tempo médio (h)':m.tempo_medio_entrega_horas,'Entregas antes da publicação':m.entregues_antes_publicacao}));sets.Cumprimento=d.cumprimento.map(m=>({'Data':m.data_priorizacao,Revisor:m.professor_nome,'Gestor NQ':m.gestor_nome,'Matriz de Oferta':m.matriz_oferta,Semestre:m.semestre_oferta,Bloco:m.bloco,Esteira:m.esteira,Tipo:m.tipo_avaliacao,Priorizadas:m.total_priorizadas,Entregas:m.total_entregues,'No dia':m.entregues_no_dia,Posteriormente:m.entregues_posteriormente,Pendentes:m.total_pendentes,'Em verificação':m.total_em_verificacao,'Encerradas sem entrega':m.encerrados_sem_entrega,'Cumprimento (%)':m.percentual_cumprimento_priorizacao,'Entregas antes da publicação':m.entregues_antes_publicacao}));sets.Pendências=d.pendencias.map(m=>({...row(m),Situação:m.situacao,'Status atual Monday':m.status_monday_atual,'Classificação':classificationLabels[m.classificacao_pendencia]??m.classificacao_pendencia,'Sincronização':syncLabels[m.situacao_sincronizacao]??m.situacao_sincronizacao,'Última sincronização':localTime(m.sincronizacao_monday),'Bloqueio preventivo':m.bloqueio_preventivo_priorizacao===true?'Sim':m.bloqueio_preventivo_priorizacao===false?'Não':null,'Ação recomendada':actionLabels[m.acao_recomendada]??m.acao_recomendada,'Primeira priorização':m.primeira_priorizacao,'Última priorização':m.ultima_priorizacao,'Dias pendentes':m.dias_pendencia,Reprogramações:m.total_reprogramacoes,Atenção:m.nivel_atencao}));}
// Repriorização visual: os cartões representam pares matriz/lote.
// A seleção, a numeração e a compensação efetivas são sempre do motor Supabase.
const cardKey=c=>JSON.stringify([c.matriz,c.lote]);
const cardCompare=(a,b)=>a.localeCompare(b,'pt-BR',{numeric:true,sensitivity:'base'});
const num=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
function selectedCards(f,matrices){
 const cards=[];
 for(let i=0;i<2;i++){
  const m=matrices.find(x=>x.matriz===f.matrices[i]);
  if(!m)continue;
  const lots=[...new Set(m.lotes||[])].sort(cardCompare);
  const selected=f.lots[i].length?lots.filter(l=>f.lots[i].includes(l)):lots;
  for(const lote of selected){const c={matriz:m.matriz,lote};if(!cards.some(x=>cardKey(x)===cardKey(c)))cards.push(c);}
 }
 return cards;
}
function reconcileCards(f,matrices){
 const all=selectedCards(f,matrices),allowed=new Map(all.map(c=>[cardKey(c),c]));
 const keys=f.orderMode==='personalizada'?(f.cardOrder||[]).map(cardKey).filter(k=>allowed.has(k)):[];
 for(const k of allowed.keys())if(!keys.includes(k))keys.push(k);
 f.cardOrder=[...new Set(keys)].map(k=>allowed.get(k));
}
function exactOrder(a,b){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((c,i)=>cardKey(c)===cardKey(b[i])&&Number(c.posicao)===i+1);
}
function clearDynamicDraft(){
 draft=null;configId=null;dynamicDraft=null;delete sets.Rascunho;delete sets['Fila atual'];$('publish').hidden=true;
 if(tab==='Rascunho'||tab==='Fila atual'){$('table').replaceChildren();$('summary').textContent='Rascunho anterior invalidado. Gere novamente.';}
}
function initForm(matrices){
 const preferred=['E2A RADIAL','E2A LATO SENSU'];
 const names=matrices.map(x=>x.matriz);
 const selected=[...preferred.filter(x=>names.includes(x)),...names.filter(x=>!preferred.includes(x))].slice(0,2);
 return {matrices:[selected[0]||'',selected[1]||''],lots:[[],[]],qty:[0,0,0,0],statuses:(dynamicOptions.status||[]).map(x=>x.valor),comp:true,orderMode:'automatica',cardOrder:[]};
}
async function setSavedConfigKey(date){
 savedConfigKey=null;
 try{const {data}=await window.biSupabase.auth.getSession();const uid=data?.session?.user?.id;if(uid)savedConfigKey='nq-priorizacao-config-v1:'+uid+':'+date;}catch{}
}
function rememberConfig(id){try{if(savedConfigKey)localStorage.setItem(savedConfigKey,String(id));}catch{}}
function forgetConfig(){try{if(savedConfigKey)localStorage.removeItem(savedConfigKey);}catch{}}
function rememberedConfig(){try{const id=Number(savedConfigKey&&localStorage.getItem(savedConfigKey));return Number.isSafeInteger(id)&&id>0?id:null;}catch{return null;}}
function acceptDraft(id,d){
 if(!d||!Array.isArray(d.materiais)||d.publicado===true)throw Error('O motor não retornou um rascunho válido.');
 configId=id;dynamicDraft=d;draft=d.materiais.filter(m=>m.destino==='Prioridade');
 sets.Rascunho=draft.map(m=>({...row(m),Situação:'Não publicado'}));
 sets['Fila atual']=d.materiais.filter(m=>m.destino==='Fila').map(row);
 previewMode='Prioridade';
}
async function restoreConfiguration(id,{regenerate=true}={}){
 const token=seq,date=$('data').value;
 const d=await rpc('consultar_configuracao',{p_configuracao_id:id});
 if(token!==seq||date!==$('data').value)return;
 if(!d?.sucesso||d.data_priorizacao!==date||date!==today())throw Error('A configuração não pertence à data de hoje.');
 if(!Array.isArray(d.ordem_cartoes)&&d.ordem_cartoes!==null)throw Error('O servidor não retornou a ordem dos cartões. Confira a instalação da etapa 2.3.3.3.');
 const matrices=dynamicOptions?.matrizes||[];
 const f={matrices:[d.matriz_1,d.matriz_2],lots:[d.lotes_matriz_1||[],d.lotes_matriz_2||[]],
  qty:[d.quantidade_ua_matriz_1,d.quantidade_bdq_matriz_1,d.quantidade_ua_matriz_2,d.quantidade_bdq_matriz_2].map(Number),
  statuses:Array.isArray(d.status_validacao)?d.status_validacao:[],comp:d.compensacao_automatica!==false,
  orderMode:Array.isArray(d.ordem_cartoes)?'personalizada':'automatica',cardOrder:d.ordem_cartoes||[]};
 if(f.matrices.some(m=>!matrices.some(x=>x.matriz===m))||f.lots.some((ls,i)=>ls.some(l=>!matrices.find(x=>x.matriz===f.matrices[i])?.lotes?.includes(l))))throw Error('As opções da configuração salva mudaram. Gere uma nova configuração.');
 const originalOrder=f.cardOrder.slice();reconcileCards(f,matrices);
 if(f.orderMode==='personalizada'&&!exactOrder(originalOrder,f.cardOrder))throw Error('Os cartões da configuração salva mudaram. Revise os lotes e gere uma nova configuração.');
 clearDynamicDraft();formState=f;rememberConfig(id);
 if(d.pode_gerar_rascunho===true&&regenerate){
  const result=await rpc('gerar_rascunho_dinamico',{p_configuracao_id:id});
  if(token!==seq||date!==$('data').value)return;
  acceptDraft(id,result);tab='Rascunho';status('Configuração '+id+' recuperada. Rascunho recalculado pelo motor, não publicado.');
 }else{
  if(d.situacao==='PUBLICADO')publishedId=id;
  status('Configuração '+id+' recuperada ('+d.situacao+'). Nenhum rascunho publicado.');
 }
}
function renderDynamic(){
 const host=$('dynamic');host.replaceChildren();host.hidden=mode!=='integrada'||!access.pode_criar_rascunho||$('data').value!==today();if(host.hidden)return;
 const hero=el('div');hero.className='pr-rv-hero';hero.append(el('h3','Repriorização visual do dia'),el('p','Arraste os cartões de matriz e lote para definir a sequência real de novas prioridades. As pendências elegíveis dos dias anteriores continuam na distribuição.'));host.append(hero);
 if(!dynamicOptions){host.append(el('p','Opções dinâmicas indisponíveis. Atualize para consultar.'));return;}
 const matrices=dynamicOptions.matrizes||[];if(matrices.length<2){host.append(el('p','São necessárias duas matrizes disponíveis.'));return;}
 const limit=Number(dynamicOptions.limite_diario)||10;
 if(!formState)formState=initForm(matrices);
 const f=formState;reconcileCards(f,matrices);
 const settings=el('details');settings.className='pr-rv-settings';settings.append(el('summary','Configuração da distribuição — cotas e filtros'));
 const config=el('div');config.className='pr-rv-config';settings.append(config);
 const grid=el('div');grid.className='pr-dynamic-grid';config.append(grid);
 const label=(parent,t,control)=>{const l=el('label',t);l.append(control);parent.append(l);return control;};
 const toggle=(parent,t,control)=>{const l=el('label');l.className='pr-rv-check';l.append(control,el('span',t));parent.append(l);return control;};
 for(let i=0;i<2;i++){
  const card=el('section');card.className='pr-dynamic-card';card.append(el('h4','Matriz '+(i+1)));grid.append(card);
  const mat=el('select');mat.append(new Option('Selecione a matriz',''));matrices.forEach(m=>mat.append(new Option(m.matriz,m.matriz)));mat.value=f.matrices[i];label(card,'Matriz de oferta',mat);
  const lot=el('fieldset');lot.className='pr-lot-list';card.append(lot);
  const refreshLots=()=>{lot.replaceChildren(el('legend','Lotes / blocos (nenhum marcado = todos)'));const available=matrices.find(m=>m.matriz===mat.value)?.lotes||[];f.lots[i]=f.lots[i].filter(x=>available.includes(x));for(const x of available){const c=el('input');c.type='checkbox';c.checked=f.lots[i].includes(x);toggle(lot,x,c);c.onchange=()=>{f.lots[i]=c.checked?[...new Set([...f.lots[i],x])]:f.lots[i].filter(v=>v!==x);invalidate();};}if(!available.length)lot.append(el('small','Selecione uma matriz.'));};refreshLots();
  mat.onchange=()=>{f.matrices[i]=mat.value;f.lots[i]=[];refreshLots();invalidate();};
  const q=el('div');q.className='pr-rv-quotas';card.append(q);for(let j=0;j<2;j++){const n=el('input');n.type='number';n.min=0;n.max=limit;n.step=1;n.value=Number.isFinite(f.qty[i*2+j])?f.qty[i*2+j]:'';label(q,j?'BDQs por revisor':'UAs por revisor',n);n.oninput=()=>{f.qty[i*2+j]=n.value===''?NaN:Number(n.value);invalidate();};}
 }
 const controls=el('div');controls.className='pr-rv-options';config.append(controls);
 for(const st of dynamicOptions.status||[]){const c=el('input');c.type='checkbox';c.checked=f.statuses.includes(st.valor);toggle(controls,st.rotulo,c);c.onchange=()=>{f.statuses=c.checked?[...new Set([...f.statuses,st.valor])]:f.statuses.filter(x=>x!==st.valor);invalidate();};}
 const comp=el('input');comp.type='checkbox';comp.checked=f.comp;toggle(controls,'Compensar entre matrizes (mesmo material e revisor)',comp);comp.onchange=()=>{f.comp=comp.checked;invalidate();};
 const msg=el('p');msg.className='pr-rv-config-msg';msg.setAttribute('role','status');config.append(msg);
 const board=el('div');board.className='pr-rv-board';host.append(board,settings);
 const left=el('section');left.className='pr-rv-panel';left.append(el('h4','Prioridade do dia por bloco'),el('p','Arraste pela alça ou use as setas. Alt + ↑/↓ também altera a posição.'));board.append(left);
 const orderState=el('p');orderState.className='pr-rv-order-state';orderState.setAttribute('aria-live','polite');left.append(orderState);
 const list=el('ul');list.className='pr-rv-list';list.setAttribute('aria-label','Ordem dos cartões de matriz e lote');left.append(list);
 const actions=el('div');actions.className='pr-rv-actions';left.append(actions);
 const generateButton=el('button','Salvar prioridade de hoje');generateButton.type='button';generateButton.className='pr-rv-primary';actions.append(generateButton);
 const reset=el('button','Voltar à automática');reset.type='button';reset.className='pr-rv-secondary';actions.append(reset);
 const settingsButton=el('button','Configurar cotas e filtros');settingsButton.type='button';settingsButton.className='pr-rv-settings-button';actions.append(settingsButton);
 settingsButton.onclick=()=>{settings.open=true;settings.scrollIntoView({behavior:'smooth',block:'nearest'});settings.querySelector('select')?.focus({preventScroll:true});};
 const quotaStatus=el('p');quotaStatus.className='pr-rv-quota-status';quotaStatus.setAttribute('aria-live','polite');left.append(quotaStatus);
 const recovery=el('details');recovery.className='pr-rv-recovery';recovery.append(el('summary','Recuperar configuração salva pelo ID'));const recoveryRow=el('div');recoveryRow.className='pr-rv-actions';const recoveryId=el('input');recoveryId.type='number';recoveryId.min=1;recoveryId.placeholder='ID';recoveryId.setAttribute('aria-label','ID da configuração salva');const recoveryButton=el('button','Recuperar');recoveryButton.type='button';recoveryButton.className='pr-rv-secondary';recoveryRow.append(recoveryId,recoveryButton);recovery.append(recoveryRow);left.append(recovery);
 recoveryButton.onclick=()=>run(async()=>{const id=Number(recoveryId.value);if(!Number.isSafeInteger(id)||id<1)throw Error('Informe o ID da configuração.');await restoreConfiguration(id);render();});
 const right=el('section');right.className='pr-rv-panel pr-rv-preview';board.append(right);
 const valid=()=>f.matrices.every(x=>matrices.some(m=>m.matriz===x))&&f.matrices[0]!==f.matrices[1]&&f.statuses.length>0&&f.qty.every(x=>Number.isInteger(x)&&x>=0)&&f.qty.reduce((a,b)=>a+b,0)>=1&&f.qty.reduce((a,b)=>a+b,0)<=limit&&f.cardOrder.length>0;
 const invalidate=()=>{if(configId||dynamicDraft||draft){clearDynamicDraft();status('Configuração alterada. Gere um novo rascunho antes de publicar.');}reconcileCards(f,matrices);update();};
 const moveCard=(from,to,focus=false)=>{
  if(busy||from===to||from<0||to<0||to>=f.cardOrder.length)return;
  const cards=f.cardOrder.slice();const [moved]=cards.splice(from,1);cards.splice(to,0,moved);f.cardOrder=cards;f.orderMode='personalizada';invalidate();
  if(focus)list.children[to]?.focus();
 };
 function renderCards(){
  list.replaceChildren();
  orderState.textContent=f.orderMode==='personalizada'?'Ordem personalizada — será aplicada pelo motor ao gerar o rascunho.':'Ordem automática — o motor mantém as regras originais até você mover um cartão.';
  reset.disabled=f.orderMode!=='personalizada';
  if(!f.cardOrder.length){list.append(el('li','Selecione matrizes e lotes para visualizar os cartões.'));return;}
  for(const [i,c] of f.cardOrder.entries()){
   const li=el('li');li.className='pr-rv-card';li.dataset.matriz=norm(c.matriz).includes('lato')?'lato':'radial';li.dataset.cardIndex=String(i);li.tabIndex=0;li.setAttribute('aria-label',`${i+1}. ${c.matriz}, ${c.lote}`);
   const grip=el('span','⋮⋮');grip.className='pr-rv-grip';grip.setAttribute('aria-hidden','true');li.append(grip,el('strong',i+1));const info=el('div');info.className='pr-rv-card-info';const chip=el('small',c.matriz);chip.className='pr-rv-chip';info.append(chip,el('b',c.lote));
   const potential=(dynamicOptions.distribuicao||[]).filter(x=>x.matriz===c.matriz&&x.lote===c.lote&&f.statuses.includes(x.status));
   const count=t=>potential.filter(x=>x.material===t).reduce((n,x)=>n+(Number(x.total)||0),0);
   info.append(el('small',`${count('UA')} UA · ${count('BDQ')} BDQ potenciais`));li.append(info);
   const arrows=el('div');arrows.className='pr-rv-arrows';
   for(const [delta,title] of [[-1,'Subir'],[1,'Descer']]){const b=el('button',delta<0?'↑':'↓');b.type='button';b.title=title+' '+c.lote;b.setAttribute('aria-label',title+' '+c.matriz+' '+c.lote);b.disabled=i+delta<0||i+delta>=f.cardOrder.length;b.onclick=()=>moveCard(i,i+delta,true);arrows.append(b);}
   li.append(arrows);li.onkeydown=e=>{if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();moveCard(i,i+(e.key==='ArrowUp'?-1:1),true);}};
   let drag=null;li.addEventListener('pointerdown',e=>{
    if(busy||e.button!==0||e.target.closest('button')||(e.pointerType==='touch'&&!e.target.closest('.pr-rv-grip')))return;
    drag={id:e.pointerId,y:e.clientY,target:i,started:false};li.setPointerCapture(e.pointerId);
   });
   li.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;if(!drag.started&&Math.abs(e.clientY-drag.y)<5)return;
    drag.started=true;li.classList.add('pr-rv-dragging');e.preventDefault();
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.pr-rv-card');if(target&&list.contains(target))drag.target=Number(target.dataset.cardIndex);
    [...list.children].forEach((n,k)=>n.classList.toggle('pr-rv-drop',k===drag.target&&k!==i));
   });
   const end=(e,apply)=>{if(!drag||e.pointerId!==drag.id)return;const target=drag.target,started=drag.started;drag=null;li.classList.remove('pr-rv-dragging');[...list.children].forEach(n=>n.classList.remove('pr-rv-drop'));if(li.hasPointerCapture(e.pointerId))li.releasePointerCapture(e.pointerId);if(apply&&started)moveCard(i,target);};
   li.addEventListener('pointerup',e=>end(e,true));li.addEventListener('pointercancel',e=>end(e,false));list.append(li);
  }
 }
 reset.onclick=()=>{f.orderMode='automatica';f.cardOrder=[];invalidate();};
 function renderPreview(){
  right.replaceChildren(el('h4','Fila de UAs e BDQs resultante'),el('p','Dentro de cada bloco, a ordem automática do BI é mantida. A coluna Δ mostra a variação de posição por revisor.'));
  if(!dynamicDraft){
   const chips=el('div');chips.className='pr-rv-chips';for(const title of ['Total','Pendências anteriores','Novas UAs','Novos BDQs']){const chip=el('div');chip.append(el('b','—'),el('span',title));chips.append(chip);}right.append(chips);
   const wrap=el('div');wrap.className='pr-rv-table-wrap';const tbl=el('table');tbl.className='pr-rv-table';const head=el('thead'),tr=el('tr');['#','Material','Prazo','Prio. auto','Δ'].forEach(x=>tr.append(el('th',x)));head.append(tr);tbl.append(head);
   const tb=el('tbody'),r=el('tr'),cell=el('td');cell.colSpan=5;const empty=el('div');empty.className='pr-rv-empty';empty.append(el('strong','Nenhum rascunho válido'),el('p','Configure as cotas, organize os cartões e salve a prioridade de hoje para gerar a fila real.'));cell.append(empty);r.append(cell);tb.append(r);tbl.append(tb);wrap.append(tbl);right.append(wrap);return;
  }
  const d=dynamicDraft,all=d.materiais,items=all.filter(m=>m.destino==='Prioridade'),fila=all.filter(m=>m.destino==='Fila');
  const count=o=>items.filter(m=>m.origem_priorizacao===o).length;
  const title=el('p',`Configuração ${configId} · Rascunho não publicado · Ordem ${f.orderMode==='personalizada'?'personalizada':'automática'}`);title.className='pr-rv-caption';right.append(title);
  const summary=el('div');summary.className='pr-rv-chips';for(const [name,value] of [['Total',items.length],['Pendências anteriores',count('Pendente anterior')],['Transferidas',count('Pendente transferida')],['Novas UAs',d.total_novas_uas],['Novos BDQs',d.total_novos_bdqs],['Compensados',d.total_compensados]]){const c=el('div');c.append(el('b',value??'—'),el('span',name));summary.append(c);}right.append(summary);
  const switches=el('div');switches.className='pr-rv-actions';for(const [key,name,total] of [['Prioridade','Prioridades',items.length],['Fila','Fila',fila.length]]){const b=el('button',`${name} (${total})`);b.type='button';b.setAttribute('aria-selected',String(previewMode===key));b.onclick=()=>{previewMode=key;renderPreview();};switches.append(b);}right.append(switches);
  const wrap=el('div');wrap.className='pr-rv-table-wrap';const t=el('table');t.className='pr-rv-table';const head=el('thead'),tr=el('tr');
  ['#','Material','Prazo','Prio. auto','Δ'].forEach(x=>tr.append(el('th',x)));head.append(tr);t.append(head);
  const body=el('tbody');const rows=(previewMode==='Fila'?fila:items).slice().sort((a,b)=>String(a.professor_nome||a.professor_email||'').localeCompare(String(b.professor_nome||b.professor_email||''),'pt-BR')||(num(a.ordem_distribuicao)??Infinity)-(num(b.ordem_distribuicao)??Infinity));
  let previousReviewer=null;
  for(const m of rows){
   const reviewer=m.professor_email||m.professor_nome||'Revisor não identificado';
   if(previousReviewer!==reviewer){const group=el('tr');group.className='pr-rv-group';const cell=el('td',clean(m.professor_nome||m.professor_email)||'Revisor não identificado');cell.colSpan=5;group.append(cell);body.append(group);previousReviewer=reviewer;}
   const tr=el('tr'),order=num(m.ordem_distribuicao),auto=num(m.ordem_automatica_original);const delta=order!==null&&auto!==null?auto-order:null;
   const material=el('td');material.append(el('b',m.codigo_ua||String(m.monday_item_id??'—')),el('small',[m.tipo_material_dinamico||m.categoria_material,m.matriz_oferta,m.bloco].filter(Boolean).join(' · ')));
   if(m.origem_priorizacao){const origin=el('small',m.origem_priorizacao);origin.className='pr-rv-origin';origin.dataset.origin=m.origem_priorizacao;material.append(origin);}
   const deadline=m.prazo_entrega||m.prazo_validacao||m.prazo_revalidacao;const dl=typeof deadline==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(deadline)?deadline.split('-').reverse().join('/'):deadline;
   const diff=el('td',delta===null?'—':delta>0?'↑ '+delta:delta<0?'↓ '+Math.abs(delta):'—');diff.className=delta>0?'pr-rv-up':delta<0?'pr-rv-down':'';
   const pos=el('td',order??'—');pos.className='pr-rv-pos';tr.append(pos,material,el('td',dl||'—'),el('td',auto??'—'),diff);body.append(tr);
  }
  if(!rows.length){const tr=el('tr'),cell=el('td','Nenhum material nesta visão.');cell.colSpan=5;tr.append(cell);body.append(tr);}
  t.append(body);wrap.append(t);right.append(wrap);
  if(access.pode_publicar&&items.length){const publish=el('button','Publicar prioridades');publish.type='button';publish.className='pr-rv-primary';publish.onclick=()=>$('publish').click();right.append(publish);}
  const detail=el('details');detail.className='pr-rv-recovery';detail.append(el('summary','Distribuição por revisor'));const groups=new Map();
  for(const m of items){const k=m.professor_email;const r=groups.get(k)||{name:clean(m.professor_nome),old:0,transfer:0,ua:0,bdq:0,comp:0,total:0};r.total++;if(m.origem_priorizacao==='Pendente anterior')r.old++;else if(m.origem_priorizacao==='Pendente transferida')r.transfer++;else if(m.origem_priorizacao==='Nova'){if(m.categoria_material==='Unidade de Aprendizagem')r.ua++;else r.bdq++;if(m.compensacao_entre_matrizes===true)r.comp++;}groups.set(k,r);}
  const dw=el('div');dw.className='pr-rv-table-wrap';const dt=el('table');dt.className='pr-rv-table';const dh=el('tr');['Revisor','Anteriores','Transferidas','Novas UA','Novos BDQ','Compensados','Total'].forEach(x=>dh.append(el('th',x)));dt.append(dh);for(const r of [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name))){const tr=el('tr');[r.name,r.old,r.transfer,r.ua,r.bdq,r.comp,r.total].forEach(x=>tr.append(el('td',x)));dt.append(tr);}dw.append(dt);detail.append(dw);right.append(detail);
 }
 function update(){const total=f.qty.reduce((a,b)=>a+b,0);msg.textContent=valid()?`Novos por revisor: ${f.qty[0]+f.qty[2]} UA + ${f.qty[1]+f.qty[3]} BDQ = ${total}. Pendências elegíveis são adicionais, mesmo fora dos filtros.`:`Selecione duas matrizes distintas, pelo menos um status e cotas inteiras com total de 1 a ${limit}.`;quotaStatus.textContent=valid()?`Novos por revisor: ${total} (${f.qty[0]+f.qty[2]} UA + ${f.qty[1]+f.qty[3]} BDQ). Pendências adicionais preservadas.`:'Defina as cotas e os filtros para gerar o rascunho.';generateButton.disabled=!valid();renderCards();renderPreview();}
 update();
 generateButton.onclick=()=>run(async()=>{
  if(!valid()||$('data').value!==today())throw Error('Configuração inválida.');
  const token=seq;
  const order=f.orderMode==='personalizada'?f.cardOrder.map((c,i)=>({matriz:c.matriz,lote:c.lote,posicao:i+1})):null;
  const payload={data_priorizacao:today(),matriz_1:f.matrices[0],matriz_2:f.matrices[1],lotes_matriz_1:f.lots[0],lotes_matriz_2:f.lots[1],quantidade_matriz_1:f.qty[0]+f.qty[1],quantidade_matriz_2:f.qty[2]+f.qty[3],materiais:[...(f.qty[0]+f.qty[2]>0?['UA']:[]),...(f.qty[1]+f.qty[3]>0?['BDQ']:[])],quantidade_ua_matriz_1:f.qty[0],quantidade_bdq_matriz_1:f.qty[1],quantidade_ua_matriz_2:f.qty[2],quantidade_bdq_matriz_2:f.qty[3],status_validacao:f.statuses,compensacao_automatica:f.comp,ordem_cartoes:order};
  clearDynamicDraft();
  const saved=await rpc('salvar_configuracao',{p_configuracao:payload});
  const id=saved?.configuracao_id;if(!id||!saved.sucesso)throw Error('Configuração não confirmada.');
  if(order?(!exactOrder(saved.ordem_cartoes,order)||saved.ordenacao_personalizada!==true):saved.ordem_cartoes!==null)throw Error('O Supabase não confirmou a ordem enviada. Nenhum rascunho será publicado.');
  if(token!==seq||$('data').value!==payload.data_priorizacao)return;
  const compAjustada=typeof saved.compensacao_automatica==='boolean'&&saved.compensacao_automatica!==f.comp;
  if(typeof saved.compensacao_automatica==='boolean')f.comp=saved.compensacao_automatica;
  rememberConfig(id);
  const d=await rpc('gerar_rascunho_dinamico',{p_configuracao_id:id});
  if(token!==seq||$('data').value!==payload.data_priorizacao)return;
  acceptDraft(id,d);tab='Rascunho';status(`Configuração ${id}: ${draft.length} prioridades não publicadas.`+(compAjustada?' Compensação conforme configuração confirmada pelo motor.':''));render();
 });
 if(access.pode_cancelar){const cancel=el('details');cancel.className='pr-rv-recovery';cancel.append(el('summary','Cancelar configuração'));const id=el('input');id.type='number';id.min=1;id.value=publishedId||configId||'';const c=el('button','Cancelar configuração');label(cancel,'ID da configuração a cancelar',id);cancel.append(c);host.append(cancel);c.onclick=()=>run(async()=>{const n=Number(id.value);if(!Number.isSafeInteger(n)||n<1)throw Error('Informe o ID da configuração.');const reason=prompt('Motivo do cancelamento (mínimo 10 caracteres)');if(reason===null)return;if(reason.trim().length<10)throw Error('Motivo insuficiente.');if(!confirm(`Cancelar configuração ${n}?`))return;await rpc('cancelar_dinamica',{p_configuracao_id:n,p_motivo:reason.trim()});if(publishedId===n)publishedId=null;if(rememberedConfig()===n)forgetConfig();await load();status(`Configuração ${n} cancelada.`);});}
}
function renderProductivityChart(rows){const host=$('productivity-chart');host.replaceChildren();host.hidden=tab!=='Produtividade';if(host.hidden)return;host.append(el('h3','Entregas reconhecidas por revisor e dia'));const max=Math.max(1,...rows.map(r=>Number(r.Entregas)||0));for(const r of rows){const line=el('div');line.className='pr-prod-line';line.append(el('span',`${r.Data} · ${r.Revisor}`));const track=el('div');track.className='pr-prod-track';const bar=el('div');bar.style.width=`${Math.max(0,Number(r.Entregas)||0)/max*100}%`;track.append(bar);line.append(track,el('strong',r.Entregas??0));host.append(line);}if(!rows.length)host.append(el('p','Sem entregas no recorte.'));}
function render(){const rows=(sets[tab]||[]).map(display);const cards=$('cards');cards.replaceChildren();for(const [label,key] of [['Publicadas no dia',tabs[0]],['Fila documental','Fila'],['Conferência','Conferência'],['Fila atual','Fila atual'],['Rascunho','Rascunho']]){if(!access.pode_consultar_geral&&key!==tabs[0])continue;const c=el('div');c.append(el('small',label),el('strong',sets[key]?.length??'—'));cards.append(c);} for(const [label,value] of [['Entregas no período',(sets.Produtividade||[]).reduce((n,r)=>n+Number(r.Entregas||0),0)],['Estoque total de pendências',sets.Pendências?.length],['Cumprimento do dia',sets[tabs[0]]?.length?((sets[tabs[0]].filter(r=>r['Cumpriu após publicação']===true).length/sets[tabs[0]].length)*100).toFixed(1)+'%':null]]){if(!sets.Produtividade)continue;const c=el('div');c.append(el('small',label),el('strong',value??'—'));cards.append(c);} if(indicatorSummary){for(const [label,key] of indicatorCards){const c=el('div');c.append(el('small',label),el('strong',indicatorSummary[key]??'—'));c.title='Estoque atual; independente do período. Não equivale à elegibilidade final do motor.';if(key==='total_sincronizacao_desatualizada'||key==='total_bloqueados_priorizacao')c.dataset.alert=String(Number(indicatorSummary[key])>0);cards.append(c);}} $('tabs').replaceChildren();for(const t of tabs){if(!access.pode_consultar_geral&& ![tabs[0],tabs[3],...indicatorTabs].includes(t))continue;const b=el('button',t);b.setAttribute('aria-selected',String(t===tab));b.onclick=()=>{tab=t;render();};$('tabs').append(b);} $('filters').replaceChildren();$('meta').replaceChildren();$('meta').hidden=true;
const materialCols=ageTabs.includes(tab)?[...cols.slice(0,13),...ageKeys,...cols.slice(13)]:cols;
const keys=indicatorKeys[tab]|| (tab==='Metas'?metaKeys:tab==='Histórico'?['Data',...materialCols,'Conceito final','Entrega']:[...materialCols,...(tab==='Conferência'?['UC','Situação documental','Motivos','Registros agrupados']:[]) ]);
const filters=[];for(const k of ['Gestor NQ','Revisor','Material','Compensação','Matriz de Oferta','Semestre','Bloco','Esteira','Tipo','Situação','Atenção','Conferência das datas','Status atual Monday','Classificação','Sincronização','Bloqueio preventivo','Data']){const vals=[...new Set(rows.map(r=>r[k]).filter(Boolean))].sort();if(!vals.length)continue;const l=el('label',k),s=el('select');s.append(new Option('Todos',''));vals.forEach(v=>s.append(new Option(v,v)));l.append(s);$('filters').append(l);filters.push([k,s]);s.onchange=table;}
const search=el('input');search.placeholder=tab==='Metas'?'Pesquisar nome ou e-mail':'Pesquisar UC, ID UA ou revisor';$('filters').append(search);search.oninput=table;function table(){const list=rows.filter(r=>norm([r['UC / Título'],r['ID UA'],r.UC,r.Revisor,r['E-mail']].join(' ')).includes(norm(search.value))).filter(r=>filters.every(([k,s])=>!s.value||String(r[k])===s.value));$('summary').textContent=(tab==='Fila atual'&&!sets[tab]?'Fila atual: não consultada ou indisponível para esta data/perfil':`${tab}: ${list.length} de ${rows.length} registros`)+(tab==='Pendências'?' — estoque atual, independente do período; sincronização e bloqueios são indicadores sobrepostos, não categorias adicionais':tab==='Cumprimento'?' — coortes por data; ciclos repetidos não são materiais únicos':tab==='Produtividade'?' — somente revisores com atividade; dimensões de material não disponíveis':'');if(ageTabs.includes(tab))$('summary').textContent+=' — '+(['Histórico','Prioridades do dia'].includes(tab)?'tempo registrado na publicação':(tab==='Fila atual'?'tempo calculado na última consulta':'tempo calculado na geração do rascunho'))+' | 0–5 dias: verde; 6–10: amarelo; acima de 10: vermelho; cinza: sem informação ou ressalva.';const h=el('thead'),tr=el('tr');keys.forEach(k=>{const c=el('th',k);c.dataset.col=k;tr.append(c);});h.append(tr);const body=el('tbody');for(const r of list){const tr=el('tr');keys.forEach(k=>{const c=el('td',r[k]??(ageKeys.includes(k)?'Sem informação':'—'));c.dataset.col=k;if(ageKeys.slice(0,2).includes(k)){c.dataset.age=ageLevel(r[k],r['Conferência das datas']);c.title=r['Conferência das datas']||'Indicador não registrado';}if(k==='Sincronização'||k==='Bloqueio preventivo')c.dataset.alert=String(r[k]==='Desatualizada'||r[k]==='Sem sincronização'||r[k]==='Sim');if(k==='Status'||k==='Status atual Monday'||k==='Situação'||k==='Classificação'){const v=norm(r[k]);c.dataset.status=v.includes('revalidar')?'revalidar':v.includes('liberado')?'liberado':v.includes('ajuste')?'ajuste':v==='validado'?'validado':v.includes('pendencia')?'pendencia':v.includes('ressalva')?'ressalva':'';}tr.append(c);});body.append(tr);}$('table').replaceChildren(h,body);renderProductivityChart(list);}table();
if(tab==='Metas'&&access.pode_configurar_metas){$('meta').hidden=false;const s=el('select');rows.forEach(r=>s.append(new Option(r.Revisor,r['E-mail'])));const n=el('input');n.type='number';n.min=1;n.max=10;n.value=2;const b=el('button','Salvar meta');b.onclick=()=>run(async()=>{if(!Number.isInteger(+n.value)||+n.value<1||+n.value>10)throw Error('Capacidade de 1 a 10.');const reason=prompt('Justificativa da alteração');if(reason===null)return;await rpc('configurar_meta',{p_professor_email:s.value,p_capacidade:+n.value,p_justificativa:reason});await load();});$('meta').append(s,n,b);}
const modes=$('mode');modes.hidden=!access.pode_criar_rascunho||$('data').value!==today();modes.replaceChildren();if(!modes.hidden){for(const [v,l] of [['integrada','Integrada — UA e BDQ'],['tradicional','Tradicional — UA']]){const b=el('button',l);b.setAttribute('aria-selected',String(mode===v));b.onclick=()=>{if(mode===v)return;mode=v;draft=null;configId=null;dynamicDraft=null;delete sets.Rascunho;delete sets['Fila atual'];tab=tabs[0];status('Modo alterado. Gere um novo rascunho.');render();};modes.append(b);}}
renderDynamic();
const daily=$('daily');daily.replaceChildren();daily.hidden=mode!=='tradicional'||!access.pode_configurar_metas||$('data').value!==today();if(!daily.hidden){const n=el('input');n.type='number';n.min=1;n.max=10;n.value=2;const scope=el('select');for(const [v,l] of [['todos','Todos os revisores'],['gestor','Por gestor NQ'],['individual','Revisor específico']])scope.append(new Option(l,v));const target=el('select');const refresh=()=>{target.replaceChildren();target.hidden=scope.value==='todos';const options=scope.value==='individual'?(sets.Metas||[]).map(r=>[r['E-mail'],clean(r.Revisor)]):[...new Set([...(sets.Fila||[]),...(sets['Prioridades do dia']||[]),...(sets.Conferência||[])].map(r=>r['Gestor NQ']).filter(Boolean))].map(v=>[v,v]);options.forEach(([v,l])=>target.append(new Option(l,v)));};scope.onchange=refresh;refresh();const b=el('button','Aplicar quantidade do dia');b.onclick=()=>run(async()=>{if(!Number.isInteger(+n.value)||+n.value<1||+n.value>10)throw Error('Informe 1 a 10 UAs');if(!confirm('Alterar capacidade somente para hoje?'))return;await rpc('capacidade_dia',{p_data:$('data').value,p_capacidade:+n.value,p_escopo:scope.value,p_alvo:target.hidden?null:target.value});await load();await generate();});daily.append(el('label','UAs por revisor — somente hoje'),n,scope,target,b);}
$('draft').hidden=mode!=='tradicional'||!access.pode_criar_rascunho||$('data').value!==today();$('publish').hidden=!access.pode_publicar||!draft||!draft.length;$('export').hidden=!access.pode_exportar_geral;}
async function load(){const token=++seq;draft=null;configId=null;dynamicDraft=null;dynamicOptions=null;sets={};indicatorSummary=null;access={};savedConfigKey=null;formState=null;render();const a=await rpc('acesso_estado');if(token!==seq)return;access=a;const date=$('data').value;if(!date||!$('inicio').value||$('inicio').value>date||$('inicio').value<'2026-12-01'||date>today())throw Error('Selecione um período válido a partir de 01/12/2026 até hoje.');const [day,hist,ind]=await Promise.all([rpc('historico',{p_data_inicio:date,p_data_fim:date}),rpc('historico',{p_data_inicio:$('inicio').value,p_data_fim:date}),rpc('indicadores',{p_data_inicio:$('inicio').value,p_data_fim:date})]);if(token!==seq)return;sets[tabs[0]]=day.materiais.map(row);sets.Histórico=hist.materiais.map(row);indicators(ind);if(a.pode_consultar_geral){const [doc,conf,metas]=await Promise.allSettled([rpc('documental',{p_data:date}),date===today()?rpc('conferencia'):Promise.resolve({materiais:[]}),rpc('metas_consulta',{p_data:date})]);if(token!==seq)return;const d=doc.value||{};sets.Fila=d.Fila||[];const original=new Map((d['Prioridade 01-12']||[]).map(r=>[r['ID UA'],r]));for(const r of [...sets[tabs[0]],...sets.Histórico]){const o=original.get(r['ID UA']);if(o&&(!r.Data||r.Data===date)){r['Origem documental']=o.Origem;r.Unidade=o.Unidade;}}sets.Conferência=conference([...(d['Prioridade 01-12']||[]).filter(x=>x.destino_importacao!=='Prioridade'),...(d['Conferência ontem']||[]).map(x=>({...x,'Situação documental':x.Situação})),...(conf.value?.materiais||[]).map(row)]);sets.Metas=(metas.value||[]).map(m=>({Revisor:m.professor_nome,'E-mail':m.professor_email,Capacidade:m.capacidade_diaria,'Meta permanente':m.meta_permanente,Utilizada:m.total_publicado,'Disponível':m.capacidade_disponivel}));const errors=[doc,conf,metas].filter(x=>x.status==='rejected');if(mode==='tradicional'&&date===today()&&a.pode_criar_rascunho){try{const current=await rpc('gerar_rascunho',{p_data:date});if(token!==seq)return;sets['Fila atual']=current.materiais.filter(m=>m.destino==='Fila').map(row);}catch(e){if(token!==seq)return;errors.push({reason:e});}}if(date===today()&&a.pode_criar_rascunho){try{dynamicOptions=await rpc('opcoes_dinamicas');}catch(e){errors.push({reason:e});}if(token!==seq)return; if(dynamicOptions){await setSavedConfigKey(date);if(token!==seq)return;}}status(errors.length?'Consultas complementares indisponíveis: '+errors.map(x=>x.reason.message).join('; '):'Fila documental preservada. Conferências com o mesmo ID UA agrupadas; registros sem ID permanecem separados.');if(date===today()&&mode==='integrada'&&dynamicOptions&&a.pode_criar_rascunho){const saved=rememberedConfig();if(saved){try{await restoreConfiguration(saved);if(token!==seq)return;}catch(e){if(token!==seq)return;status('Configuração salva não recuperada: '+e.message);}}}}else{if(![tabs[0],tabs[3],...indicatorTabs].includes(tab))tab=tabs[0];status('Consulta individual.');}render();}
async function run(fn){if(busy)return;busy=true;const buttons=[...document.querySelectorAll('#viewPriorizacao button,#viewPriorizacao input,#viewPriorizacao select')].map(b=>[b,b.disabled]);buttons.forEach(([b])=>b.disabled=true);try{await fn();}catch(e){status(e.message);if(mode==='integrada'){clearDynamicDraft();render();}else{draft=null;$('publish').hidden=true;}}finally{busy=false;buttons.forEach(([b,disabled])=>b.disabled=disabled);}}
window.biPriorizacao={abrir:()=>run(async()=>{$('data').min=$('inicio').min='2026-12-01';$('data').max=$('inicio').max=today();if(!$('data').value){$('data').value=today();$('inicio').value='2026-12-01';}await load();})};
$('refresh').onclick=()=>run(load);for(const id of ['data','inicio'])$(id).onchange=()=>{draft=null;$('publish').hidden=true;run(load);};
async function generate(){const token=seq;configId=null;dynamicDraft=null;const d=await rpc('gerar_rascunho',{p_data:$('data').value});if(token!==seq)return;draft=d.materiais.filter(m=>m.destino==='Prioridade');sets.Rascunho=draft.map(m=>({...row(m),Ordem:m.ordem_distribuicao,'Situação':'Não publicado'}));sets['Fila atual']=d.materiais.filter(m=>m.destino==='Fila').map(row);tab='Rascunho';status('Rascunho não publicado. Fila atual recalculada.');render();} $('draft').onclick=()=>run(generate);
$('publish').onclick=()=>run(async()=>{if(!draft?.length||!access.pode_publicar)return;if(!confirm(`Publicar ${draft.length} materiais?`))return;const id=configId;const r=await rpc(id?'publicar_dinamica':'publicar',{p_data:$('data').value,p_materiais:draft,...(id?{p_configuracao_id:id}:{})});if(id)publishedId=id;tab=tabs[0];await load();status(`Lote ${r.lote_id}: ${r.total_publicado} publicados.`);});
$('export').onclick=()=>run(async()=>{if(!access.pode_exportar_geral||!window.XLSX)throw Error('Exportação indisponível.');const w=XLSX.utils.book_new();for(const [name,rs] of [['Prioridade '+$('data').value.slice(8),sets[tabs[0]]],['Fila',sets.Fila],['Conferência',sets.Conferência],['Metas',sets.Metas],['Histórico',sets.Histórico],['Fila atual',sets['Fila atual']],['Rascunho não publicado',sets.Rascunho],...indicatorTabs.map(t=>[t,sets[t]])]){const withAge=name.startsWith('Prioridade ')||['Histórico','Fila atual','Rascunho não publicado'].includes(name);const base=withAge?[...cols.slice(0,13),...ageKeys,...cols.slice(13)]:cols.slice(0,11);const keys=indicatorKeys[name]||(name==='Metas'?metaKeys:[...base,...new Set((rs||[]).flatMap(Object.keys).filter(k=>k!=='Cumpriu após publicação'&&!base.includes(k)&&(withAge||!ageKeys.includes(k))))]);const safe=v=>typeof v==='string'&&/^[=+\-@]/.test(v)?"'"+v:v;const s=XLSX.utils.aoa_to_sheet([keys,...(rs||[]).map(display).map(r=>keys.map(k=>safe(r[k]??'')))]);if(s['!ref'])s['!autofilter']={ref:s['!ref']};s['!cols']=keys.map(k=>({wch:k==='UC / Título'?55:k==='ID UA'?35:k==='Ordem'?9:k==='Revisor'||k==='Gestor NQ'?32:22}));XLSX.utils.book_append_sheet(w,s,name);}XLSX.writeFile(w,`Priorizacao_${$('data').value}.xlsx`);});
window.biSupabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){++seq;access={};sets={};draft=null;configId=null;publishedId=null;dynamicDraft=null;dynamicOptions=null;formState=null;savedConfigKey=null;mode='integrada';render();}});
})();
