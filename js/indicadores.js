(function () {
  "use strict";

  const STATUS_AJUSTE = new Set([
    "Ajustes - CONTEUDISTA E DA",
    "Ajustes - MODELAGEM",
    "Ajustes - GERÊNCIA DE TECNOLOGIA"
  ]);

  let chartOpBloco, chartOpStatus, chartDiasFaixas, chartDiasBloco, chartHistDia, chartHistAcum;

  function unicos(dados) {
    return typeof window.consolidarUAs === "function" ? window.consolidarUAs(dados || []) : (dados || []);
  }
  function texto(v, fallback="Em branco") { return v === null || v === undefined || String(v).trim()==="" ? fallback : String(v).trim(); }
  function setText(id, value) { const el=document.getElementById(id); if(el) el.textContent=value; }
  function initChart(id, atual) {
    const el=document.getElementById(id); if(!el || typeof echarts === "undefined") return null;
    atual?.dispose(); return echarts.init(el);
  }
  function ehNQ(x){ return ["Liberado para validação - NQ","Revalidar - NQ"].includes(x.status_validacao); }
  function ehAjuste(x){ return STATUS_AJUSTE.has(x.status_validacao); }

  function renderOperacional(dados) {
    const rows=unicos(dados);
    const cats={validadas:0,nq:0,ajuste:0,aLiberar:0};
    const blocos=new Map();
    rows.forEach(x=>{
      const b=texto(x.bloco,"Em branco");
      if(!blocos.has(b)) blocos.set(b,{total:0,validadas:0,nq:0,ajuste:0,aLiberar:0});
      const r=blocos.get(b); r.total++;
      if(x.status_validacao==="Validado"){r.validadas++;cats.validadas++;}
      if(ehNQ(x)){r.nq++;cats.nq++;}
      if(ehAjuste(x)){r.ajuste++;cats.ajuste++;}
      if(x.nao_liberada === true){r.aLiberar++;cats.aLiberar++;}
    });
    setText("opValidadas",cats.validadas); setText("opNQ",cats.nq); setText("opAjuste",cats.ajuste); setText("opALiberar",cats.aLiberar);
    const arr=Array.from(blocos.entries()).sort((a,b)=>a[0].localeCompare(b[0],"pt-BR",{numeric:true}));
    const tb=document.getElementById("tbodyGraficoOperacional");
    if(tb) tb.innerHTML=arr.length?arr.map(([b,r])=>`<tr><td>${b}</td><td>${r.total}</td><td>${r.validadas}</td><td>${r.nq}</td><td>${r.ajuste}</td><td>${r.aLiberar}</td></tr>`).join(""):'<tr><td colspan="6" class="empty-table">Nenhum registro nos filtros atuais.</td></tr>';

    chartOpBloco=initChart("graficoOperacionalBloco",chartOpBloco);
    chartOpBloco?.setOption({tooltip:{trigger:"axis"},legend:{top:0},grid:{left:45,right:20,top:50,bottom:60},xAxis:{type:"category",data:arr.map(x=>x[0]),axisLabel:{rotate:30}},yAxis:{type:"value",minInterval:1},series:[
      {name:"Validadas",type:"bar",stack:"total",data:arr.map(x=>x[1].validadas)},
      {name:"Em NQ",type:"bar",stack:"total",data:arr.map(x=>x[1].nq)},
      {name:"Em ajuste",type:"bar",stack:"total",data:arr.map(x=>x[1].ajuste)},
      {name:"Não liberadas",type:"bar",stack:"total",data:arr.map(x=>x[1].aLiberar)}
    ]});

    chartOpStatus=initChart("graficoOperacionalStatus",chartOpStatus);
    chartOpStatus?.setOption({tooltip:{trigger:"item"},legend:{bottom:0},series:[{type:"pie",radius:["45%","72%"],data:[
      {name:"Validadas",value:cats.validadas},{name:"Em NQ",value:cats.nq},{name:"Em ajuste",value:cats.ajuste},{name:"Não liberadas",value:cats.aLiberar}
    ],label:{formatter:"{b}\n{c}"}}]});
  }

  function diasEntre(a,b){ if(!a||!b)return null; const x=new Date(a),y=new Date(b); if(Number.isNaN(x.getTime())||Number.isNaN(y.getTime()))return null; return Math.max(0,Math.round((y-x)/86400000)); }
  function fmtData(v){ if(!v)return "--"; const d=new Date(v); return Number.isNaN(d.getTime())?"--":d.toLocaleDateString("pt-BR"); }
  function mediana(nums){ if(!nums.length)return 0; const s=[...nums].sort((a,b)=>a-b),m=Math.floor(s.length/2); return s.length%2?s[m]:(s[m-1]+s[m])/2; }

  let chartDiasConcluidos=null;
  let diasFonte=[], evidencias=null, nomes=new Map(), consulta=false, formulariosDias=null;
  const normDias=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
  function nomeDias(v){return texto(v,'—').split(',').map(n=>nomes.get(normDias(n))||n.trim()).join(', ');}
  async function carregarDiasEvidencias(){
    if(consulta)return; consulta=true; const b=document.getElementById('diasEvidencias');if(b)b.disabled=true;
    const ler=async(view,campos,ordem)=>{const out=[];for(let i=0;i<100000;i+=500){const {data,error}=await window.biSupabase.from(view).select(campos).order(ordem).range(i,i+499);if(error)throw error;out.push(...(data||[]));if((data||[]).length<500)return out;}throw Error('Limite de leitura atingido');};
    try{setText('diasFonteStatus','Consultando formulários e cadastro oficial…');const results=await Promise.allSettled([ler('vw_materiais_monday_avaliacoes_autenticadas','id,monday_item_id,validacao_material_item_id,avaliador,avaliador_padronizado,matriz_oferta_padronizada,origem_matriz_oferta,semestre_oferta,formulario_avaliacao,conceito_final,data_avaliacao,data_avaliacao_hora,contabilizar_produtividade,classificacao_formulario,fonte_identificacao_avaliador,situacao_cadastro_avaliador,categoria_material','id'),ler('vw_banco_professores_nq','vinculo_id,docente,email','vinculo_id')]);
    if(results[1].status==='fulfilled'){const map=new Map();for(const r of results[1].value){for(const k of [normDias(r.email),normDias(r.docente)])if(k&&r.docente){if(!map.has(k))map.set(k,new Set());map.get(k).add(r.docente);}}nomes=new Map([...map].filter(([,v])=>v.size===1).map(([k,v])=>[k,[...v][0]]));}
    if(results[0].status!=='fulfilled'){formulariosDias=null;evidencias=null;}
    if(results[0].status==='fulfilled'){formulariosDias=results[0].value;const aliases=new Map();for(const r of formulariosDias){if(r.avaliador&&r.avaliador_padronizado&&r.fonte_identificacao_avaliador!=='Formulário original'){const k=normDias(r.avaliador);if(!aliases.has(k))aliases.set(k,new Set());aliases.get(k).add(r.avaliador_padronizado);}}for(const [k,v] of aliases)if(v.size===1)nomes.set(k,[...v][0]);evidencias=new Map();for(const r of formulariosDias){if(r.contabilizar_produtividade!==true)continue;const k=String(r.validacao_material_item_id??'');if(!k)continue;if(!evidencias.has(k))evidencias.set(k,[]);evidencias.get(k).push(r);}}
    setText('diasFonteStatus',results.map((r,i)=>r.status==='fulfilled'?`${i?'Cadastro':'Formulários'}: ${r.value.length} registros`:`${i?'Cadastro':'Formulários'} indisponíveis: ${r.reason?.message||'erro'}`).join(' · ')+(formulariosDias?` · Operacionais: ${formulariosDias.filter(r=>r.contabilizar_produtividade===true).length} · Excluídos: ${formulariosDias.filter(r=>r.contabilizar_produtividade===false).length}`:'')+' — evidência histórica, não baixa automática.');renderDias(diasFonte);
    }finally{consulta=false;if(b)b.disabled=false;}
  }
  function evidenciaDias(x){
    const vazio=t=>[t,'','','','','','','',''];
    if(!evidencias)return vazio('Não consultada');
    const k=String(x.monday_item_validacao??'');if(!k)return vazio('Sem vínculo Monday');
    const rs=(evidencias.get(k)||[]).filter(r=>normDias(r.matriz_oferta_padronizada)&&normDias(r.matriz_oferta_padronizada)===normDias(x.matriz_oferta)&&r.semestre_oferta&&normDias(r.semestre_oferta)===normDias(x.semestre_oferta)&&r.avaliador&&diaCivil(r.data_avaliacao||r.data_avaliacao_hora)!==null).sort((a,b)=>String(b.data_avaliacao_hora||b.data_avaliacao).localeCompare(String(a.data_avaliacao_hora||a.data_avaliacao)));
    const r=rs[0];return r?[String(r.conceito_final||'').trim()?'Formulário localizado (histórico)':'Formulário sem conceito final',r.avaliador_padronizado||nomeDias(r.avaliador),dataBR(r.data_avaliacao||r.data_avaliacao_hora),r.conceito_final,r.formulario_avaliacao,r.matriz_oferta_padronizada,r.origem_matriz_oferta,String(r.monday_item_id??''),coerenciaDias(x,r)]:vazio('Sem evidência correspondente');
  }
  function coerenciaDias(x,r){const f=diaCivil(r.data_avaliacao||r.data_avaliacao_hora),a=diaCivil(x.data_liberacao_validacao),b=diaCivil(x.data_validacao);if(f===null||a===null)return 'Datas insuficientes';if(f<a)return 'Anterior à liberação';if(x.status_validacao!=='Validado'||b===null||b<a)return 'Ciclo não confirmado';return f>b?'Posterior à validação':'Compatível com intervalo (não comprova ciclo)';}
  function dataBR(v){const n=diaCivil(v);return n===null?'—':new Date(n).toISOString().slice(0,10).split('-').reverse().join('/');}

  function diaCivil(v){
    if(!v)return null;
    const s=String(v); let k;
    if(/^\d{4}-\d{2}-\d{2}$/.test(s)) k=s;
    else {const d=new Date(v); if(!Number.isFinite(+d))return null; k=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bahia',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).filter(p=>p.type!=='literal').reduce((o,p)=>(o[p.type]=p.value,o),{}); k=`${k.year}-${k.month}-${k.day}`;}
    const n=Date.parse(k+'T00:00:00Z'); return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===k?n:null;
  }
  function intervalo(a,b,uteis){const x=diaCivil(a),y=diaCivil(b);if(x===null||y===null||y<x)return null;const n=(y-x)/86400000;if(!uteis)return n;let total=Math.floor(n/7)*5;for(let i=1;i<=n%7;i++){const d=new Date(x+i*86400000).getUTCDay();if(d!==0&&d!==6)total++;}return total;}
  function renderDias(dados){
    diasFonte=dados||[];
    const el=id=>document.getElementById(id), prazo=Math.min(365,Math.max(1,Number(el('diasPrazo')?.value)||7)), uteis=el('diasModo')?.value==='uteis',visao=el('diasVisao')?.value||'todos';
    const hoje=new Date().toISOString();
    const sem=el("diasSemestre");if(sem){const prev=sem.value;sem.replaceChildren(new Option("Todos",""),...[...new Set(diasFonte.map(x=>x.semestre_oferta).filter(Boolean))].sort().map(v=>new Option(v,v)));sem.value=[...sem.options].some(o=>o.value===prev)?prev:"";}
    const rows=unicos(diasFonte.filter(x=>!sem?.value||String(x.semestre_oferta)===sem.value)).filter(x=>ehNQ(x)||ehAjuste(x)||x.eh_ajuste===true||x.status_validacao==='Validado').map(x=>{const tipo=ehNQ(x)?'pendente':x.status_validacao==='Validado'?'concluido':'ajuste';return {...x,tipo,dias:tipo==='ajuste'?null:intervalo(x.data_liberacao_validacao,tipo==='pendente'?hoje:x.data_validacao,uteis)};});
    const esc=v=>texto(v,'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const pend=rows.filter(x=>x.tipo==='pendente'), nums=rows.filter(x=>x.tipo==='concluido'&&x.dias!==null).map(x=>x.dias);
    setText('diasMedia',nums.length?(nums.reduce((a,b)=>a+b,0)/nums.length).toFixed(1):'—');setText('diasMediana',nums.length?mediana(nums).toFixed(1):'—');
    setText('diasPend',pend.filter(x=>x.status_validacao==='Liberado para validação - NQ').length);setText('diasReval',pend.filter(x=>x.status_validacao==='Revalidar - NQ').length);setText('diasAjuste',rows.filter(x=>x.tipo==='ajuste').length);setText('diasSemData',rows.filter(x=>x.tipo!=='ajuste'&&x.dias===null).length);
    setText('diasPendSemData',pend.filter(x=>x.dias===null).length);setText('diasAte7',pend.filter(x=>x.dias!==null&&x.dias<=prazo).length);setText('diasAcima15',pend.filter(x=>x.dias!==null&&x.dias>prazo).length);
    setText('diasRisco',pend.filter(x=>x.dias!==null&&x.dias>=Math.ceil(prazo*.8)&&x.dias<=prazo).length);setText('diasP90',nums.length?[...nums].sort((a,b)=>a-b)[Math.ceil(nums.length*.9)-1]:'—');
    const faixas=[[0,3],[4,7],[8,15],[16,30],[31,Infinity]];
    const opFaixas=(nome,values)=>({tooltip:{trigger:'axis'},grid:{left:45,right:20,top:25,bottom:40},xAxis:{type:'category',data:['0–3','4–7','8–15','16–30','31+']},yAxis:{type:'value',minInterval:1},series:[{name:nome,type:'bar',data:values}]});
    chartDiasFaixas=initChart('graficoDiasFaixas',chartDiasFaixas);chartDiasFaixas?.setOption(opFaixas('Aguardando NQ',faixas.map(([a,b])=>pend.filter(x=>x.dias!==null&&x.dias>=a&&x.dias<=b).length)),true);
    chartDiasConcluidos=initChart('graficoDiasConcluidos',chartDiasConcluidos);chartDiasConcluidos?.setOption(opFaixas('Validados',faixas.map(([a,b])=>nums.filter(n=>n>=a&&n<=b).length)),true);
    const m=new Map();pend.forEach(x=>{const n=nomeDias(x.revisor_validador||x.gestor_validacao_nq||'Não informado');m.set(n,(m.get(n)||0)+1);});const top=[...m].sort((a,b)=>b[1]-a[1]).slice(0,15).reverse();
    chartDiasBloco=initChart('graficoDiasBloco',chartDiasBloco);chartDiasBloco?.setOption({tooltip:{trigger:'axis'},grid:{left:340,right:40,top:15,bottom:30},xAxis:{type:'value',minInterval:1},yAxis:{type:'category',data:top.map(x=>x[0]),axisLabel:{width:325,overflow:'break'}},series:[{type:'bar',data:top.map(x=>x[1])}]});

    const av=el('diasAvaliador');if(av){const prev=av.value;av.replaceChildren(new Option('Todos',''),...[...new Set(rows.map(x=>evidenciaDias(x)[1]).filter(Boolean))].sort().map(v=>new Option(v,v)));av.value=[...av.options].some(o=>o.value===prev)?prev:'';}
    const dadosTabela=rows.filter(x=>(visao==='todos'||x.tipo===visao)&&(!av?.value||evidenciaDias(x)[1]===av.value)).sort((a,b)=>(b.dias??-1)-(a.dias??-1));
    const cells=x=>[x.titulo,x.unidade_material||x.id_ua,x.bloco,x.matriz_oferta,nomeDias(x.gestor_validacao_nq),nomeDias(x.revisor_validador),x.status_validacao,dataBR(x.data_liberacao_validacao),dataBR(x.data_validacao),x.dias??'—',x.tipo==='ajuste'?'Tempo em ajuste indisponível':x.dias===null?'Sem data confiável':x.dias>prazo?'Acima do prazo':'Dentro do prazo',x.semestre_oferta,...evidenciaDias(x),String(x.monday_item_validacao??'')];
    setText('diasResumo',`${dadosTabela.length} materiais · exibindo até 500; exportação inclui todos da visão. Indicadores e gráficos respeitam os filtros globais e semestre; visão e avaliador filtram a tabela. Dias úteis não descontam feriados.`);
    const tb=el('tbodyDiasValidacao');if(tb)tb.innerHTML=dadosTabela.length?dadosTabela.slice(0,500).map(x=>'<tr>'+cells(x).map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="22">Nenhum material nesta visão.</td></tr>';
    ['diasPrazo','diasModo','diasVisao','diasSemestre','diasAvaliador'].forEach(id=>{if(el(id))el(id).onchange=()=>renderDias(diasFonte);});
    renderProd();
    if(el('diasEvidencias'))el('diasEvidencias').onclick=carregarDiasEvidencias;
    if(el('diasExportar'))el('diasExportar').onclick=()=>{const headers=['Título','UA','Bloco','Matriz','Gestor','Revisor','Status','Liberação','Validação','Dias','Prazo','Semestre','Evidência','Avaliador','Data formulário','Conceito final','Tipo de avaliação','Matriz da avaliação','Origem da matriz','ID formulário Monday','Coerência temporal','ID material Monday'];if(window.XLSX){const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([headers,...dadosTabela.map(cells)]);ws['!autofilter']={ref:ws['!ref']};ws['!cols']=headers.map((h,i)=>({wch:i===0?42:Math.max(18,h.length+3)}));XLSX.utils.book_append_sheet(wb,ws,'Dias para validação');XLSX.writeFile(wb,'dias-validacao.xlsx');return;}const csv=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';const linhas=[headers,...dadosTabela.map(cells)];const url=URL.createObjectURL(new Blob(['\ufeff'+linhas.map(r=>r.map(csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='dias-validacao.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  }


  let chartProd=null, chartProdComp=null, chartProdCat=null;
  function renderProd(){
    const el=id=>document.getElementById(id);if(!el('prodTabela'))return;
    const base=[...new Map((formulariosDias||[]).filter(r=>r.contabilizar_produtividade===true).map(r=>[String(r.monday_item_id),r])).values()];
    const dims={prodAv:'avaliador_padronizado',prodSem:'semestre_oferta',prodMat:'matriz_oferta_padronizada',prodCat:'categoria_material',prodTipo:'formulario_avaliacao',prodCon:'conceito_final'};
    const val=(r,k)=>texto(r[k],'Não informado');
    for(const [id,k] of Object.entries(dims)){
      const e=el(id),old=e.value;
      const values=['',...[...new Set(base.map(r=>val(r,k)))].sort((a,b)=>a.localeCompare(b,'pt-BR'))];
      if(JSON.stringify(Array.from(e.options,o=>o.value))!==JSON.stringify(values)){
        e.replaceChildren(...values.map(v=>new Option(v||'Todos',v)));
        e.value=values.includes(old)?old:'';
      }
      e.onchange=()=>renderProd();
    }
    el('prodAplicar').onclick=()=>renderProd();
    el('prodLimpar').onclick=()=>{for(const id of [...Object.keys(dims),'prodIni','prodFim'])el(id).value='';el('prodAgrupar').value='mes';renderProd();};
    const ini=el('prodIni').value,fim=el('prodFim').value;
    const rows=base.filter(r=>{const n=diaCivil(r.data_avaliacao||r.data_avaliacao_hora),d=n===null?'':new Date(n).toISOString().slice(0,10);return (!ini||d&&d>=ini)&&(!fim||d&&d<=fim)&&Object.entries(dims).every(([id,k])=>!el(id).value||val(r,k)===el(id).value);});
    const count=r=>new Set(r.map(x=>String(x.validacao_material_item_id??'')).filter(Boolean)).size;
    const conceito=r=>!!String(r.conceito_final??'').trim();
    const dia=r=>{const n=diaCivil(r.data_avaliacao||r.data_avaliacao_hora);return n===null?'':new Date(n).toISOString().slice(0,10);};
    const metrics=rs=>{const com=rs.filter(conceito), dias=new Set(rs.map(dia).filter(Boolean)).size, comData=com.filter(r=>dia(r)).length;
      return {total:rs.length,com:com.length,dias,validado:com.filter(r=>normDias(r.conceito_final)==='validado').length,ajustes:com.filter(r=>normDias(r.conceito_final).startsWith('ajustes')).length,media:dias?comData/dias:null,val:rs.filter(r=>normDias(r.formulario_avaliacao)==='validacao').length,rev:rs.filter(r=>normDias(r.formulario_avaliacao)==='revalidacao').length};};
    const m=metrics(rows), pct=(a,b)=>b?(100*a/b).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—';
    const num=n=>n===null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:2});
    for(const [id,v] of Object.entries({prodTaxa:pct(m.com,m.total),prodAprov:pct(m.validado,m.com),prodAjust:pct(m.ajustes,m.com),prodMedia:num(m.media),prodDiasAtivos:m.dias,prodVal:m.val,prodRev:m.rev}))setText(id,formulariosDias?v:'—');
    const grupos=new Map();for(const r of rows){const n=val(r,'avaliador_padronizado');if(!grupos.has(n))grupos.set(n,[]);grupos.get(n).push(r);}
    const resumo=[...grupos].map(([n,r])=>[n,r.length,r.filter(conceito).length,r.filter(x=>!conceito(x)).length,count(r),r.filter(x=>normDias(x.formulario_avaliacao)==='validacao').length,r.filter(x=>normDias(x.formulario_avaliacao)==='revalidacao').length]).sort((a,b)=>b[1]-a[1]);
    for(const [id,v] of Object.entries({prodTotal:rows.length,prodCom:rows.filter(conceito).length,prodSemCon:rows.filter(r=>!conceito(r)).length,prodPessoas:grupos.size,prodMateriais:count(rows)}))setText(id,formulariosDias?v:'—');
    setText('prodStatus',formulariosDias?`${rows.length} formulários operacionais nos filtros próprios. Materiais distintos = IDs vinculados, não quantidade de UCs.`:'Consulte avaliações e responsáveis para carregar a produtividade.');
    const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    el('prodTabela').innerHTML=resumo.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')||'<tr><td colspan="7">Sem registros nesta visão.</td></tr>';
    const desempenho=[...grupos].map(([nome,rs])=>[nome,metrics(rs)]).sort((a,b)=>b[1].com-a[1].com);
    const cats=new Map();for(const r of rows){const k=val(r,'categoria_material');cats.set(k,(cats.get(k)||0)+1);}
    const categorias=[...cats].sort((a,b)=>b[1]-a[1]);
    chartProdComp=initChart('prodComparativo',chartProdComp);chartProdComp?.setOption({tooltip:{trigger:'axis'},legend:{top:0},grid:{left:15,right:25,top:45,bottom:20,containLabel:true},yAxis:{type:'category',inverse:true,data:desempenho.map(x=>x[0]),axisLabel:{width:220,overflow:'truncate'}},xAxis:{type:'value',minInterval:1},series:[{name:'Com conceito',type:'bar',stack:'total',data:desempenho.map(x=>x[1].com),itemStyle:{color:'#64037e'}},{name:'Sem conceito',type:'bar',stack:'total',data:desempenho.map(x=>x[1].total-x[1].com),itemStyle:{color:'#d99a24'}}]});
    chartProdCat=initChart('prodCategorias',chartProdCat);chartProdCat?.setOption({tooltip:{trigger:'axis'},grid:{left:15,right:25,top:20,bottom:20,containLabel:true},yAxis:{type:'category',inverse:true,data:categorias.map(x=>x[0])},xAxis:{type:'value',minInterval:1},series:[{name:'Formulários',type:'bar',data:categorias.map(x=>x[1]),itemStyle:{color:'#64037e'}}]});
    const meses=new Map();for(const r of rows){const n=diaCivil(r.data_avaliacao||r.data_avaliacao_hora);if(n===null)continue;const d=new Date(n).toISOString().slice(0,10),k=el('prodAgrupar').value==='dia'?d:el('prodAgrupar').value==='semana'?new Date(n-((new Date(n).getUTCDay()+6)%7)*86400000).toISOString().slice(0,10):d.slice(0,7);meses.set(k,(meses.get(k)||0)+1);}
    const serie=[...meses].sort();chartProd=initChart('prodGrafico',chartProd);chartProd?.setOption({tooltip:{trigger:'axis'},grid:{left:50,right:25,bottom:65},xAxis:{type:'category',data:serie.map(r=>r[0]),axisLabel:{rotate:35}},yAxis:{type:'value',minInterval:1},series:[{type:'bar',data:serie.map(r=>r[1]),itemStyle:{color:'#64037e'}}]});
    for(const id of ['prodIni','prodFim','prodAgrupar'])el(id).onchange=()=>renderProd();
    el('prodExport').disabled=!formulariosDias||!rows.length;el('prodExport').onclick=()=>{if(!window.XLSX){alert('Biblioteca Excel indisponível. Recarregue a página.');return;}const wb=XLSX.utils.book_new();const add=(name,data)=>{const ws=XLSX.utils.aoa_to_sheet(data);ws['!autofilter']={ref:ws['!ref']};XLSX.utils.book_append_sheet(wb,ws,name);};add('Resumo',[['Avaliador','Formulários','Com conceito','Sem conceito','IDs materiais distintos','Validação','Revalidação'],...resumo]);add('Formulários',[['ID formulário Monday','ID material Monday','Avaliador original','Avaliador padronizado','Data','Semestre','Matriz','Origem matriz','Categoria','Tipo','Conceito','Situação cadastro'],...rows.map(r=>[String(r.monday_item_id),String(r.validacao_material_item_id??''),r.avaliador,r.avaliador_padronizado,dataBR(r.data_avaliacao||r.data_avaliacao_hora),r.semestre_oferta,r.matriz_oferta_padronizada,r.origem_matriz_oferta,r.categoria_material,r.formulario_avaliacao,r.conceito_final,r.situacao_cadastro_avaliador])]);add('Desempenho',[['Avaliador','Formulários','Com conceito','Dias ativos','Com conceito por dia ativo (com data)','Completude','Conceito Validado (% com conceito)','Ajustes (% com conceito)','Validação','Revalidação'],...desempenho.map(([n,x])=>[n,x.total,x.com,x.dias,x.media,pct(x.com,x.total),pct(x.validado,x.com),pct(x.ajustes,x.com),x.val,x.rev])]);add('Categorias',[['Categoria','Formulários'],...categorias]);add('Evolução',[['Período','Formulários'],...serie]);XLSX.writeFile(wb,'produtividade-nq.xlsx');};
  }

  function chaveData(v){ if(!v)return null; const d=new Date(v); if(Number.isNaN(d.getTime()))return null; return d.toISOString().slice(0,10); }
  function renderHistorico(dados){
    const rows=unicos(dados); const m=new Map();
    const integrity=document.getElementById('histIntegridade');if(integrity){integrity.replaceChildren();for(const [label,key] of [['Validação','sincronizado_validacao'],['Esteira','sincronizado_esteira'],['Registro geral','sincronizado_em']]){const times=(dados||[]).map(x=>Date.parse(x[key]||'')).filter(Number.isFinite);const tr=document.createElement('tr');for(const v of [label,times.length,(dados||[]).length-times.length,times.length?new Date(times.reduce((a,b)=>Math.max(a,b))).toLocaleString('pt-BR',{timeZone:'America/Bahia'}):'—']){const td=document.createElement('td');td.textContent=v;tr.append(td);}integrity.append(tr);}}

    function add(k,t){ if(!k)return; if(!m.has(k))m.set(k,{lib:0,val:0}); m.get(k)[t]++; }
    rows.forEach(x=>{add(chaveData(x.data_liberacao_validacao),"lib");add(chaveData(x.data_validacao),"val");});
    const arr=Array.from(m.entries()).sort((a,b)=>a[0].localeCompare(b[0])); let acum=0; const cumul=arr.map(([d,r])=>[d,acum+=r.lib]);
    const liberacoes=arr.reduce((a,[,r])=>a+r.lib,0),validacoes=arr.reduce((a,[,r])=>a+r.val,0),diasLib=arr.filter(([,r])=>r.lib>0).length;
    setText("histDiasLiberacao",diasLib); setText("histLiberacoes",liberacoes); setText("histValidacoes",validacoes); setText("histUltimoDia",arr.length?new Date(arr[arr.length-1][0]+"T12:00:00").toLocaleDateString("pt-BR"):"--");
    chartHistDia=initChart("graficoHistoricoDia",chartHistDia);
    chartHistDia?.setOption({tooltip:{trigger:"axis"},legend:{top:0},grid:{left:45,right:20,top:50,bottom:65},xAxis:{type:"category",data:arr.map(x=>x[0]),axisLabel:{rotate:45}},yAxis:{type:"value",minInterval:1},series:[{name:"Liberações",type:"bar",data:arr.map(x=>x[1].lib)},{name:"Validações",type:"line",smooth:true,data:arr.map(x=>x[1].val)}]});
    chartHistAcum=initChart("graficoHistoricoAcumulado",chartHistAcum);
    chartHistAcum?.setOption({tooltip:{trigger:"axis"},grid:{left:45,right:20,top:20,bottom:65},xAxis:{type:"category",data:cumul.map(x=>x[0]),axisLabel:{rotate:45}},yAxis:{type:"value"},series:[{type:"line",smooth:true,areaStyle:{},data:cumul.map(x=>x[1])}]});
    const tb=document.getElementById("tbodyHistorico"); if(tb) tb.innerHTML=arr.length?[...arr].reverse().slice(0,180).map(([d,r])=>`<tr><td>${new Date(d+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${r.lib}</td><td>${r.val}</td></tr>`).join(""):'<tr><td colspan="3" class="empty-table">Nenhum movimento encontrado.</td></tr>';
  }

  function renderAjustesGraficos(dados){
    const el1=document.getElementById("graficoAjustesTipo"), el2=document.getElementById("graficoAjustesTop"); if(!el1||!el2)return;
    const rows=(dados||[]).filter(ehAjuste);
    window.__aj1?.dispose(); window.__aj2?.dispose(); window.__aj1=echarts.init(el1); window.__aj2=echarts.init(el2);
    const tipos=["Ajustes - CONTEUDISTA E DA","Ajustes - MODELAGEM","Ajustes - GERÊNCIA DE TECNOLOGIA"];
    window.__aj1.setOption({tooltip:{trigger:"item"},series:[{type:"pie",radius:["45%","72%"],data:tipos.map(t=>({name:t.replace("Ajustes - ",""),value:rows.filter(x=>x.status_validacao===t).length}))}]});
    const porBloco=new Map(); rows.forEach(x=>{const b=texto(x.bloco); porBloco.set(b,(porBloco.get(b)||0)+1);}); const top=Array.from(porBloco.entries()).map(([n,v])=>({n,v})).sort((a,b)=>b.v-a.v).slice(0,10).reverse();
    window.__aj2.setOption({tooltip:{trigger:"axis",axisPointer:{type:"shadow"}},grid:{left:180,right:25,top:15,bottom:30},xAxis:{type:"value",minInterval:1},yAxis:{type:"category",data:top.map(x=>x.n),axisLabel:{width:165,overflow:"truncate"}},series:[{type:"bar",data:top.map(x=>x.v)}]});
  }

  function atualizar(dados, pagina) {
    if (!pagina || pagina === 'grafico-operacional') renderOperacional(dados);
    if (!pagina || pagina === 'dias-validacao') renderDias(dados);
    if (!pagina || pagina === 'historico') renderHistorico(dados);
    if (!pagina || pagina === 'ajustes') renderAjustesGraficos(dados);
  }
  window.addEventListener("resize",()=>[chartOpBloco,chartOpStatus,chartDiasFaixas,chartDiasConcluidos,chartDiasBloco,chartProd,chartHistDia,chartHistAcum,window.__aj1,window.__aj2].forEach(c=>c?.resize()));
  window.atualizarIndicadoresBI=atualizar;
})();
