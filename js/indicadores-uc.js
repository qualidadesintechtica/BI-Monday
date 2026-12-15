(function () {
  "use strict";
  if(window.__uc19Loaded)return; window.__uc19Loaded=true;

  const INDICADORES = [
    { id: "I1", curto: "Recursos multimídia", dim: "Interatividade", campo: "indicador_1" },
    { id: "I2", curto: "Taxonomia da Neuroaprendizagem", dim: "Modelo pedagógico", campo: "indicador_2" },
    { id: "I3", curto: "Fundamentação científica", dim: "Teórico", campo: "indicador_3" },
    { id: "I4", curto: "Recursos inovadores", dim: "Interatividade", campo: "indicador_4" },
    { id: "I5", curto: "Atualização de referenciais", dim: "Teórico", campo: "indicador_5" },
    { id: "I6", curto: "Competências profissionais", dim: "Empregabilidade", campo: "indicador_6" },
    { id: "I7", curto: "Integração à jornada da UC", dim: "Progressividade", campo: "indicador_7" }
  ];

  let cortes = { exc: 0.90, oti: 0.70, suf: 0.50 };
  const validCuts = c => c && Number.isFinite(c.exc) && Number.isFinite(c.oti) && Number.isFinite(c.suf) && c.exc<=1 && c.exc>c.oti && c.oti>c.suf && c.suf>=0;
  try { const c=JSON.parse(localStorage.getItem('bi.uc.cortes.v1')); if(validCuts(c)) cortes=c; } catch (_) {}
  let ucs = [];
  let selecionada = null;
  let ordem = "nota";
  let busca = "";
  let vista = "uc";
  let carregando = false;
  let carregado = false;
  let eventosLigados = false;
  let ultimaSincronizacao = null;
  let respostasProfessores = [];
  let criteriosRaw = [];
  let pareceresRaw = [];
  let syncHistorico = [];

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const conceito = n => n === null || n === undefined ? null : n >= cortes.exc ? "Excelente" : n >= cortes.oti ? "Ótimo" : n >= cortes.suf ? "Suficiente" : "Abaixo do suficiente";
  const nivel = n => n === null || n === undefined ? "na" : n >= cortes.exc ? "exc" : n >= cortes.oti ? "oti" : n >= cortes.suf ? "suf" : "ins";
  const num = n => n === null || n === undefined || !Number.isFinite(Number(n)) ? "—" : (Number(n)*100).toFixed(2).replace(".", ",")+"%";
  const pontos = v => v === "Excelente" ? 1 : v === "Ótimo" ? 0.8 : v === "Suficiente" ? 0.5 : null;
  const media = a => {
    const n = a.filter(v => v !== null && v !== undefined && v !== "").map(Number).filter(Number.isFinite);
    return n.length ? n.reduce((s, x) => s + x, 0) / n.length : null;
  };

  function numeroUA(row) {
    const n = Number(row.numero_ua);
    if (Number.isFinite(n) && n > 0) return n;
    const m = String(row.nome_item || "").match(/_UA(\d+)$/i);
    return m ? Number(m[1]) : 0;
  }

  function montarUCs(resumo, detalhes) {
    const porUc = new Map();

    resumo.forEach(r => {
      porUc.set(r.codigo_uc, {
        cod: r.codigo_uc,
        nome: r.nome_uc || r.codigo_uc,
        totalUas: Number(r.total_uas || 0),
        uasAvaliadas: Number(r.uas_avaliadas || 0),
        uasNaoAvaliadas: Number(r.uas_nao_avaliadas || 0),
        porIndicador: INDICADORES.map((_, i) => {
          const v = r[`indicador_${i + 1}_media`];
          return v === null || v === undefined ? null : Number(v);
        }),
        nota: r.media_geral_uc === null || r.media_geral_uc === undefined ? null : Number(r.media_geral_uc),
        classificacaoBanco: r.classificacao_uc || "Não avaliada",
        rankingBanco: Number(r.ranking_uc || 0),
        percentualConclusao: Number(r.percentual_conclusao || 0),
        linhas: []
      });
    });

    detalhes.forEach(r => {
      if (!porUc.has(r.codigo_uc)) {
        porUc.set(r.codigo_uc, {
          cod: r.codigo_uc,
          nome: r.codigo_uc,
          totalUas: 0,
          uasAvaliadas: 0,
          uasNaoAvaliadas: 0,
          porIndicador: Array(7).fill(null),
          nota: null,
          classificacaoBanco: "Não avaliada",
          rankingBanco: 0,
          percentualConclusao: 0,
          linhas: []
        });
      }

      const uc = porUc.get(r.codigo_uc);
      uc.linhas.push({
        item: r.nome_item,
        ua: numeroUA(r),
        avaliador: r.avaliador,
        data: r.data_avaliacao,
        categoria: r.categoria_material,
        conceitoFinal: r.conceito_final,
        completa: r.avaliacao_completa === true,
        valores: INDICADORES.map(ind => r[ind.campo])
      });

      const ts = Date.parse(r.synced_at || "");
      if (Number.isFinite(ts) && (!ultimaSincronizacao || ts > ultimaSincronizacao)) ultimaSincronizacao = ts;
    });

    const arr = [...porUc.values()];
    arr.forEach(uc => uc.linhas.sort((a, b) => a.ua - b.ua));
    return arr;
  }

  function valorOrdem(uc) {
    return ordem === "nota" ? uc.nota : uc.porIndicador[Number(ordem)];
  }

  function ordenadas() {
    const q = busca.trim().toLowerCase();
    return [...ucs]
      .sort((a, b) => (valorOrdem(b) ?? -1) - (valorOrdem(a) ?? -1) || (b.nota ?? -1) - (a.nota ?? -1) || a.cod.localeCompare(b.cod));
  }

  function atualizarFonte(status, detalhe) {
    const titulo = $("ucxSourceTitle");
    const texto = $("ucxSourceText");
    if (titulo) titulo.textContent = status;
    if (texto) texto.textContent = detalhe;
  }

  function renderResumo() {
    const avaliadas = ucs.filter(u => u.uasAvaliadas > 0);
    const geral = media(recorte.filter(apta).map(r => r.media_qualidade));
    const exc = avaliadas.filter(u => conceito(u.nota) === "Excelente").length;
    const oti = avaliadas.filter(u => conceito(u.nota) === "Ótimo").length;
    const suf = avaliadas.filter(u => conceito(u.nota) === "Suficiente").length;
    const na = ucs.filter(u => u.uasAvaliadas === 0).length;
    const inc = ucs.filter(u => u.uasAvaliadas > 0 && u.uasNaoAvaliadas > 0).length;
    $("ucxAbaixo").textContent = avaliadas.filter(u => nivel(u.nota) === "ins").length;

    $("ucxTotal").textContent = avaliadas.length;
    $("ucxMedia").textContent = num(geral);
    $("ucxExcelente").textContent = exc;
    $("ucxOtimo").textContent = oti;
    $("ucxSuficiente").textContent = suf;
    $("ucxNaoAvaliada").textContent = na;
    $("ucxIncompletas").textContent = inc;
    document.querySelectorAll("[data-ucx-cut]").forEach(e=>{const k=e.dataset.ucxCut; e.textContent=k==="exc"?`UCs com média ≥ ${Math.round(cortes.exc*100)}%`:k==="oti"?`De ${Math.round(cortes.oti*100)}% a menos de ${Math.round(cortes.exc*100)}%`:`De ${Math.round(cortes.suf*100)}% a menos de ${Math.round(cortes.oti*100)}%`;});
    $("ucxResumoConceitos").textContent = `${exc} excelentes · ${oti} ótimas · ${suf} suficientes · ${na} não avaliadas`;
  }

  function renderRanking() {
    const list = $("ucxLista");
    const itens = ordenadas().filter(u=>!busca || normalizarTexto(u.nome+" "+u.cod).includes(normalizarTexto(busca)));
    $("ucxContagem").textContent = `${itens.length} de ${ucs.length} UCs`;
    list.innerHTML = "";

    if (!itens.length) {
      list.innerHTML = '<div class="ucx-empty">Nenhuma UC encontrada.</div>';
      return;
    }

    itens.forEach((uc, i) => {
      const valor = valorOrdem(uc);
      const c = conceito(valor);
      const b = document.createElement("button");
      b.className = "ucx-rank-row" + (uc.cod === selecionada ? " active" : "");
      b.onclick = () => { selecionada = selecionada === uc.cod ? null : uc.cod; vista = "uc"; document.querySelectorAll("[data-ucx-view]").forEach(b => b.classList.toggle("active", b.dataset.ucxView === vista)); render(); };
      const pendencia = ` · ${uc.forms}/${uc.totalUas} com Forms`;
      b.innerHTML = `<span class="ucx-pos">${i + 1}</span><span class="ucx-rank-name"><b>${esc(uc.nome)}</b><small>${uc.uasAvaliadas} UA${uc.uasAvaliadas === 1 ? "" : "s"} avaliada${uc.uasAvaliadas === 1 ? "" : "s"}${pendencia}</small></span><span class="ucx-strip">${uc.porIndicador.map(m => `<i class="${nivel(m)}"></i>`).join("")}</span><strong>${num(valor)}</strong><span class="ucx-concept ${nivel(valor)}">${c ? c.slice(0, 3).toUpperCase() : "—"}</span>`;
      list.appendChild(b);
    });
  }

  function renderGeral() {
    const total = ucs.reduce((s,u)=>s+u.totalUas,0);
    const avaliadas = ucs.reduce((s,u)=>s+u.uasAvaliadas,0);
    const forms = ucs.reduce((s,u)=>s+u.forms,0);
    const nota = media(recorte.filter(apta).map(r=>r.media_qualidade));
    const rows = INDICADORES.map((ind,j)=>{const m=media(recorte.filter(apta).map(r=>r[`indicador_${j+1}_score`]));return `<tr><th>${esc(ind.curto)}<small>${ind.id} · ${esc(ind.dim)}</small></th><td><span class="ucx-heat ${nivel(m)}">${num(m)}</span></td><td>${conceito(m)||"Sem avaliação"}</td></tr>`;}).join("");
    return `<div class="ucx-panel-head"><div><span class="ucx-kicker">Visão geral</span><h3>Todas as UCs do recorte</h3><p>${ucs.length} UCs · ${total} UAs validadas · ${avaliadas} avaliadas com pontuação completa</p><p>${forms} com Forms · ${total-forms} sem Forms · Cobertura: ${total?(100*forms/total).toFixed(2).replace(".",",")+"%":"—"}</p></div><div class="ucx-score"><strong>${num(nota)}</strong><span>${conceito(nota)||"Não avaliada"}</span></div></div><div class="ucx-table-wrap"><table class="ucx-matrix"><thead><tr><th>Indicador</th><th>Média das UAs avaliadas</th><th>Classificação</th></tr></thead><tbody>${rows}</tbody></table></div><div class="ucx-meta">Selecione uma UC no ranking para consultar o detalhamento individual.</div>`;
  }

  function renderDetalhe(uc) {
    if (!uc) return '<div class="ucx-empty">Selecione uma UC.</div>';

    const uas = uc.linhas.map(l => l.ua);
    const porUA = Object.fromEntries(uc.linhas.map(l => [l.ua, l]));
    const rows = INDICADORES.map((ind, j) => {
      const cells = uas.map(u => {
        const l = porUA[u];
        const v = l ? l.valores[j] : null;
        const p = l?.scores[j] ?? null;
        const label = p == null ? "—" : conceito(p).slice(0,1);
        return `<td><span class="ucx-cell ${nivel(p)}" title="${esc(v || "UA ainda não avaliada")}">${label}</span></td>`;
      }).join("");
      return `<tr><th>${esc(ind.curto)}<small>${ind.id} · ${esc(ind.dim)}</small></th>${cells}<td class="ucx-med">${num(uc.porIndicador[j])}</td></tr>`;
    }).join("");

    const avaliadores = [...new Set(uc.linhas.map(l => l.avaliador).filter(Boolean))];
    const datas = uc.linhas.map(l => l.data).filter(Boolean).sort();
    const periodo = datas.length ? `${datas[0]}${datas.length > 1 && datas.at(-1) !== datas[0] ? ` a ${datas.at(-1)}` : ""}` : "—";

    return `<div class="ucx-panel-head"><div><span class="ucx-kicker">Detalhe da UC</span><h3>${esc(uc.nome)}</h3><p>${uc.uasAvaliadas}/${uc.totalUas} UAs avaliadas · ${uc.uasNaoAvaliadas} pendentes</p></div><div class="ucx-score"><strong>${num(uc.nota)}</strong><span>${conceito(uc.nota) || "Não avaliada"}</span></div></div>
      <div class="ucx-table-wrap"><table class="ucx-matrix"><thead><tr><th>Indicador</th>${uas.map(u => `<th>${esc(porUA[u].raw.codigo_ua || u)}</th>`).join("")}<th>Média</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="ucx-meta"><span><b>Avaliador(es):</b> ${esc(avaliadores.join(", ") || "—")}</span><span><b>Período:</b> ${esc(periodo)}</span><span><b>Legenda:</b> E Excelente · Ó Ótimo · S Suficiente</span></div>${detalhesUA(uc)}`;
  }

  function renderComparativo() {
    const itens = ordenadas();
    const rows = itens.map((uc, i) => `<tr><th><span>${i + 1}</span>${esc(uc.nome)}<small>${uc.uasAvaliadas}/${uc.totalUas} UAs avaliadas</small></th>${uc.porIndicador.map(m => `<td><span class="ucx-heat ${nivel(m)}">${num(m)}</span></td>`).join("")}<td><b>${num(uc.nota)}</b></td></tr>`).join("");
    const medias = INDICADORES.map((_, j) => num(media(recorte.filter(apta).map(r=>r[`indicador_${j+1}_score`]))));
    return `<div class="ucx-panel-head"><div><span class="ucx-kicker">Visão comparativa</span><h3>Comparativo por indicador</h3><p>Dados reais sincronizados da Monday via Supabase.</p></div></div><div class="ucx-table-wrap"><table class="ucx-compare"><thead><tr><th>Unidade Curricular</th>${INDICADORES.map(i => `<th title="${esc(i.curto)}">${i.id}<small>${esc(i.curto)}</small></th>`).join("")}<th>Nota</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><th>Média</th>${medias.map(m => `<td>${m}</td>`).join("")}<td>${num(media(recorte.filter(apta).map(r=>r.media_qualidade)))}</td></tr></tfoot></table></div>`;
  }

  function normalizarTexto(v) {
    return String(v || "")
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ").trim();
  }

  function campoProvavel(obj, termos) {
    const keys = Object.keys(obj || {});
    return keys.find(k => termos.some(t => normalizarTexto(k).includes(normalizarTexto(t))));
  }

  function extrairRespostas(rows) {
    return (rows || []).map(r => {
      const kResp = campoProvavel(r, ["formulario de avaliacao","formulario_avaliacao","resposta","comentario","observacao"]);
      const kProf = campoProvavel(r, ["professor","avaliador","docente"]);
      const kUc = campoProvavel(r, ["codigo_uc","uc"]);
      const kUa = campoProvavel(r, ["numero_ua","nome_item","ua"]);
      const resposta = kResp ? r[kResp] : null;
      return {
        resposta: String(resposta || "").trim(),
        professor: kProf ? String(r[kProf] || "Não informado") : "Não informado",
        uc: kUc ? String(r[kUc] || "—") : "—",
        ua: kUa ? String(r[kUa] || "—") : "—"
      };
    }).filter(x => x.resposta && x.resposta.length > 2);
  }

  function agruparRespostas() {
    const grupos = new Map();
    respostasProfessores.forEach(r => {
      const chave = normalizarTexto(r.resposta);
      if (!grupos.has(chave)) grupos.set(chave, { texto: r.resposta, total: 0, professores: new Set(), ucs: new Set(), uas: new Set() });
      const g = grupos.get(chave);
      g.total++;
      g.professores.add(r.professor);
      g.ucs.add(r.uc);
      g.uas.add(r.ua);
    });
    return [...grupos.values()].sort((a,b) => b.total - a.total);
  }

  function agruparPareceresLiteraisV222() {
    const grupos = new Map();

    pareceresRaw.forEach(r => {
      const texto = String(r.parecer || "").trim();
      if (!texto) return;

      const chave = normalizarTexto(texto);

      if (!grupos.has(chave)) {
        grupos.set(chave, {
          texto,
          total: 0,
          professores: new Set(),
          criterios: new Set(),
          materiais: new Set(),
          tipos: new Set()
        });
      }

      const g = grupos.get(chave);
      g.total++;
      g.professores.add(r.avaliador || "Não informado");
      g.criterios.add(r.criterio_titulo || `Critério ${r.numero_criterio || "—"}`);
      g.materiais.add(r.nome_item || "—");
      g.tipos.add(r.tipo_formulario || "Geral");
    });

    return [...grupos.values()].sort((a, b) => b.total - a.total);
  }

  function renderRespostas() {
    if (!pareceresRaw.length) {
      return `<div class="ucx-panel-head"><div>
        <span class="ucx-kicker">Pareceres da Monday</span>
        <h3>Respostas dos professores</h3>
        <p>Nenhum parecer textual foi localizado em <b>monday_criterios_pareceres</b>.</p>
      </div></div>
      <div class="ucx-empty">A sincronização já está preparada para preencher essa tabela quando houver pareceres na Monday.</div>`;
    }

    const grupos = agruparPareceresLiteraisV222();
    const repetidas = grupos.filter(g => g.total > 1);
    const max = Math.max(...grupos.map(g => g.total), 1);
    const professores = new Set(pareceresRaw.map(r => r.avaliador || "Não informado")).size;

    const cards = `<div class="ucx-response-kpis">
      <article><span>Pareceres</span><strong>${pareceresRaw.length}</strong></article>
      <article><span>Textos distintos</span><strong>${grupos.length}</strong></article>
      <article><span>Repetições literais</span><strong>${repetidas.length}</strong></article>
      <article><span>Avaliadores</span><strong>${professores}</strong></article>
    </div>`;

    const bars = grupos.slice(0, 10).map((g, i) => `
      <div class="ucx-response-bar">
        <span class="ucx-response-rank">${i + 1}</span>
        <div class="ucx-response-text">
          <b>${esc(g.texto)}</b>
          <small>${g.professores.size} avaliador(es) · ${g.criterios.size} critério(s) · ${g.materiais.size} material(is)</small>
        </div>
        <div class="ucx-response-meter"><i style="width:${Math.max(6, (g.total / max) * 100)}%"></i></div>
        <strong>${g.total}×</strong>
      </div>
    `).join("");

    const rows = pareceresRaw
      .slice()
      .sort((a, b) => String(b.synced_at || "").localeCompare(String(a.synced_at || "")))
      .slice(0, 100)
      .map(r => `<tr>
        <td>${esc(r.avaliador || "Não informado")}</td>
        <td>${esc(r.nome_item || "—")}</td>
        <td>${esc(r.numero_criterio ?? "—")}</td>
        <td>${esc(r.criterio_titulo || "—")}</td>
        <td>${esc(r.parecer || "—")}</td>
        <td>${esc(r.tipo_formulario || "Geral")}</td>
      </tr>`).join("");

    return `<div class="ucx-panel-head"><div>
      <span class="ucx-kicker">Pareceres da Monday</span>
      <h3>Respostas dos professores</h3>
      <p>Os pareceres abaixo vêm diretamente de <b>monday_criterios_pareceres</b>. Repetição literal e similaridade temática são tratadas separadamente.</p>
    </div></div>
    ${cards}
    <div class="ucx-response-chart">
      <h4>Respostas mais frequentes — repetição literal</h4>
      ${bars || '<div class="ucx-empty">Nenhuma repetição literal encontrada.</div>'}
    </div>
    <div class="ucx-table-wrap">
      <table class="ucx-response-table">
        <thead><tr><th>Avaliador</th><th>Material / UA</th><th>Nº</th><th>Critério</th><th>Parecer</th><th>Formulário</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  async function carregarHistoricoSync() {
    const body = $("ucxSyncBody"), status = $("ucxSyncStatus");
    if (!window.biSupabase || !body) return;
    try {
      const resp = await window.biSupabase.from("vw_bi_indicadores_sync_autorizado").select("*").order("created_at", { ascending: false }).limit(15);
      if (resp.error) throw resp.error;
      syncHistorico = resp.data || [];
      status.textContent = syncHistorico.length ? "Últimas execuções registradas" : "Ainda não há execuções registradas";
      body.innerHTML = syncHistorico.length ? syncHistorico.map(r => {
        const quando = r.created_at || r.sincronizado_em || r.quando || r.executado_em;
        return `<tr><td>${quando ? new Date(quando).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</td><td>${esc(r.status || (r.success === false ? "Erro" : "Sucesso"))}</td><td>${r.itens_lidos ?? "—"}</td><td>${r.itens_gravados ?? "—"}</td><td>${r.erros ?? 0}</td></tr>`;
      }).join("") : '<tr><td colspan="5">Nenhuma sincronização registrada ainda.</td></tr>';
    } catch (e) {
      status.textContent = "Histórico ainda não configurado no Supabase";
      body.innerHTML = '<tr><td colspan="5">A tabela sync_log ainda não está disponível. Use o arquivo docs/CONFIGURAR_SYNC_V21_1.sql incluído nesta versão.</td></tr>';
    }
  }


  function proximaAtualizacaoBRT() {
    const agora = new Date();
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        hour12: false
      }).formatToParts(agora).filter(x => x.type !== "literal").map(x => [x.type, x.value])
    );
    const hora = Number(p.hour);
    if (hora < 8) return "hoje às 08:00";
    if (hora < 13) return "hoje às 13:00";
    if (hora < 18) return "hoje às 18:00";
    return "amanhã às 08:00";
  }

  async function atualizarSeloDadosReais() {
    const selo =
      document.querySelector("[data-uc-live-badge]") ||
      document.querySelector(".uc-live-badge") ||
      document.querySelector(".ucx-live-badge") ||
      document.querySelector("#ucLiveBadge");

    if (!window.biSupabase || !selo) return;

    try {
      const resp = await window.biSupabase
        .from("vw_bi_indicadores_avaliacoes_autorizado")
        .select("synced_at")
        .not("synced_at", "is", null)
        .order("synced_at", { ascending: false })
        .limit(1);

      if (resp.error) throw resp.error;

      const synced = resp.data?.[0]?.synced_at;
      if (!synced) return;

      const ultima = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(new Date(synced));

      selo.innerHTML = `
        <span class="ucx-live-dot"></span>
        <span>
          <b>Dados reais</b><br>
          <small>Última sincronização: ${ultima}</small><br>
          <small>Próxima atualização: ${proximaAtualizacaoBRT()}</small>
        </span>
      `;
      selo.title = `Monday → Supabase · ${ultima}`;
    } catch (err) {
      console.warn("Erro ao atualizar selo de dados reais:", err);
    }
  }

  const NOMES_INDICADORES_V221 = [
    "Fundamentação científica",
    "Taxonomia da Neuroaprendizagem",
    "Jornada contínua e integrada",
    "Atualização de conhecimentos",
    "Competências profissionais",
    "Diversidade de recursos multimídia",
    "Recursos inovadores"
  ];

  function conceitoCanonicoV221(v) {
    const n = normalizarTexto(v);
    if (n.includes("excelente")) return "Excelente";
    if (n.includes("otimo")) return "Ótimo";
    if (n.includes("suficiente")) return "Suficiente";
    return null;
  }


  function obterIndicadoresAmostraV223() {
    const nomes = INDICADORES.map(i => i.curto);

    const saida = nomes.map((nome, idx) => ({
      nome,
      excelente: 0,
      otimo: 0,
      suficiente: 0,
      total: 0
    }));

    criteriosRaw.forEach(r => {
      for (let i = 1; i <= 7; i++) {
        const valor = r[`indicador_${i}`];
        const alvo = saida[i - 1];

        if (!valor) continue;

        alvo.total++;

        const n = normalizarTexto(valor);

        if (n === "excelente") alvo.excelente++;
        else if (n === "otimo") alvo.otimo++;
        else if (n === "suficiente") alvo.suficiente++;
      }
    });

    return saida;
  }

  function renderResultadoAmostraV223(){const ds=obterIndicadoresAmostraV223();return `<section class="v221-section"><h2>O resultado da amostra</h2><p>${criteriosRaw.length} UAs avaliadas · categorias originais dos Forms</p><div class="v223-legend"><span><i class="excelente"></i>Excelente</span><span><i class="otimo"></i>Ótimo</span><span><i class="suficiente"></i>Suficiente</span></div>${ds.map((d,i)=>`<div class="uc19-sample"><b>I${i+1} · ${esc(d.nome)}</b><div class="uc19-bar">${['excelente','otimo','suficiente'].map(k=>`<span class="${k}" style="width:${d.total?100*d[k]/d.total:0}%"></span>`).join('')}</div><small>${['excelente','otimo','suficiente'].map(k=>`${k}: ${d[k]} (${d.total?num(d[k]/d.total):'—'})`).join(' · ')}</small></div>`).join('')}</section>`;}

  function agruparPareceresLiteraisV223() {
    const mapa = new Map();

    pareceresRaw.forEach(r => {
      const texto = String(r.parecer || "").trim();
      if (!texto) return;

      const chave = normalizarTexto(texto);

      if (!mapa.has(chave)) {
        mapa.set(chave, {
          texto,
          total: 0,
          professores: new Set(),
          criterios: new Set(),
          materiais: new Set()
        });
      }

      const g = mapa.get(chave);
      g.total++;
      g.professores.add(r.avaliador || "Não informado");
      g.criterios.add(r.criterio_titulo || `Critério ${r.numero_criterio || "—"}`);
      g.materiais.add(r.nome_item || "—");
    });

    return [...mapa.values()].sort((a,b) => b.total - a.total);
  }

  function palavrasTemaV223(texto) {
    const stop = new Set([
      "para","com","sem","uma","umas","uns","que","dos","das","de","do","da",
      "em","no","na","nos","nas","por","como","mais","menos","muito","muita",
      "sobre","entre","este","esta","esse","essa","seu","sua","aos","ao","ou",
      "e","o","a","os","as","um","ser","foi","sao","tem","ter","deve","esta",
      "material","conteudo","unidade","atividade","atividades"
    ]);

    return normalizarTexto(texto)
      .split(/\s+/)
      .map(w => w.replace(/[^\p{L}\p{N}-]/gu, ""))
      .filter(w => w.length >= 5 && !stop.has(w));
  }

  function similaridadeV223(a,b) {
    const A = new Set(palavrasTemaV223(a));
    const B = new Set(palavrasTemaV223(b));
    if (!A.size || !B.size) return 0;
    const inter = [...A].filter(x => B.has(x)).length;
    const uniao = new Set([...A, ...B]).size;
    return inter / uniao;
  }

  function agruparTemasV223() {
    const itens = pareceresRaw
      .map(r => ({
        texto: String(r.parecer || "").trim(),
        avaliador: r.avaliador || "Não informado",
        criterio: r.criterio_titulo || `Critério ${r.numero_criterio || "—"}`,
        material: r.nome_item || "—"
      }))
      .filter(x => x.texto.length > 8);

    const grupos = [];

    for (const item of itens) {
      let melhor = null;
      let score = 0;

      for (const g of grupos) {
        const s = similaridadeV223(g.representante, item.texto);
        if (s > score) {
          score = s;
          melhor = g;
        }
      }

      if (melhor && score >= 0.28) {
        melhor.itens.push(item);
      } else {
        grupos.push({ representante: item.texto, itens: [item] });
      }
    }

    return grupos
      .filter(g => g.itens.length > 1)
      .sort((a,b) => b.itens.length - a.itens.length);
  }

  function tituloTemaV223(grupo) {
    const freq = new Map();

    grupo.itens.forEach(item => {
      palavrasTemaV223(item.texto).forEach(w => {
        freq.set(w, (freq.get(w) || 0) + 1);
      });
    });

    const termos = [...freq.entries()]
      .sort((a,b) => b[1] - a[1])
      .slice(0, 4)
      .map(([w]) => w);

    const t=normalizarTexto(grupo.representante);const labels=[[/podcast|video|audiobook|sintetizacast/,'Recursos multimídia'],[/alt.text|acessibilidade/,'Acessibilidade'],[/glossario|termos tecnicos/,'Glossário e terminologia'],[/referenc|bibliograf|fundamentacao/,'Fundamentação e referências']];const hit=labels.find(([re])=>re.test(t));return (hit?hit[1]+': ':'')+(termos.length?termos.join(' · '):'Tema recorrente');
  }

  function renderPadroesV223() {
    if (!pareceresRaw.length) {
      return `<section class="v221-section">
        <h2>Padrões recorrentes nas avaliações</h2>
        <div class="v221-empty">Nenhum parecer textual foi carregado da tabela monday_criterios_pareceres.</div>
      </section>`;
    }

    const literais = agruparPareceresLiteraisV223().filter(g => g.total > 1);
    const temas = agruparTemasV223();

    const cards = [];

    literais.slice(0,4).forEach(g => {
      cards.push(`
        <article class="v221-pattern">
          <h3>Texto repetido (normalizado)</h3>
          <b>${g.total} ocorrência(s)</b>
          <p>${esc(g.texto)}</p>
          <em>${g.professores.size} avaliador(es) · ${g.criterios.size} critério(s) · ${g.materiais.size} material(is)</em>
        </article>
      `);
    });

    temas.slice(0,6).forEach(g => {
      const avaliadores = new Set(g.itens.map(x => x.avaliador));
      const criterios = new Set(g.itens.map(x => x.criterio));
      const materiais = new Set(g.itens.map(x => x.material));

      cards.push(`
        <article class="v221-pattern">
          <h3>${esc(tituloTemaV223(g))}</h3>
          <b>${g.itens.length} parecer(es) relacionados</b>
          <p>${esc(g.itens[0].texto)}</p>
          <em>${avaliadores.size} avaliador(es) · ${criterios.size} critério(s) · ${materiais.size} material(is)</em>
        </article>
      `);
    });

    if (!cards.length) {
      const todos = pareceresRaw.slice(0,6).map(r => `
        <article class="v221-pattern">
          <h3>${esc(r.criterio_titulo || `Critério ${r.numero_criterio || "—"}`)}</h3>
          <b>1 ocorrência</b>
          <p>${esc(r.parecer || "")}</p>
          <em>${esc(r.avaliador || "Não informado")} · ${esc(r.nome_item || "—")}</em>
        </article>
      `).join("");

      return `<section class="v221-section">
        <div class="v221-title-row">
          <div>
            <h2>Padrões recorrentes nas avaliações</h2>
            <p>Os pareceres atuais ainda não formam recorrências fortes. Abaixo estão os registros mais recentes, sem inferir um padrão inexistente.</p>
          </div>
        </div>
        <div class="v221-pattern-grid">${todos}</div>
      </section>`;
    }

    return `<section class="v221-section">
      <div class="v221-title-row">
        <div>
          <h2>Padrões recorrentes nas avaliações</h2>
          <p>Repetições literais e aproximações temáticas calculadas sobre os pareceres reais sincronizados da Monday.</p>
        </div>
      </div>
      <div class="v221-pattern-grid">${cards.join("")}</div>
    </section>`;
  }

  let pf={q:'',a:'',c:'',size:25,page:0};
  function renderRespostas(){
    const grupos=agruparPareceresLiteraisV223(), rep=grupos.filter(g=>g.total>1), extras=rep.reduce((n,g)=>n+g.total-1,0);
    const opts=(key,selected)=>[...new Set(pareceresRaw.map(r=>String(r[key]??'')))].filter(Boolean).sort().map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
    const rows=pareceresRaw.filter(r=>(!pf.a||r.avaliador===pf.a)&&(!pf.c||String(r.numero_criterio)===pf.c)&&(!pf.q||normalizarTexto([r.parecer,r.nome_item,r.criterio_titulo,r.avaliador].join(' ')).includes(normalizarTexto(pf.q))));
    const pages=Math.max(1,Math.ceil(rows.length/pf.size));pf.page=Math.min(pf.page,pages-1);
    return `<div class="ucx-panel-head"><div><h3>Respostas dos professores</h3><p>${pareceresRaw.length} pareceres no recorte geral</p></div></div><div class="ucx-response-kpis">${[['Pareceres',pareceresRaw.length],['Textos distintos normalizados',grupos.length],['Grupos repetidos',rep.length],['Ocorrências adicionais',extras],['Avaliadores',new Set(pareceresRaw.map(r=>r.avaliador).filter(Boolean)).size]].map(([k,v])=>`<article><span>${k}</span><strong>${v}</strong></article>`).join('')}</div><div class="uc19-controls"><label>Pesquisar <input id="uc19pq" value="${esc(pf.q)}"></label><label>Avaliador <select id="uc19pa"><option value="">Todos</option>${opts('avaliador',pf.a)}</select></label><label>Critério <select id="uc19pc"><option value="">Todos</option>${opts('numero_criterio',pf.c)}</select></label><label>Por página <select id="uc19ps">${[10,25,50].map(n=>`<option ${n===pf.size?'selected':''}>${n}</option>`).join('')}</select></label><button id="uc19apply">Aplicar pesquisa</button></div><p>${rows.length} registros encontrados · página ${pf.page+1} de ${pages}</p><div class="uc19-controls"><button id="uc19prev" ${pf.page===0?'disabled':''}>Anterior</button><button id="uc19next" ${pf.page+1>=pages?'disabled':''}>Próxima</button></div><div class="uc19-comments">${rows.slice(pf.page*pf.size,(pf.page+1)*pf.size).map(r=>{const f=formularios.find(f=>String(f.monday_item_id)===String(r.monday_item_id));return `<article><b>${esc(r.nome_item)} · ${esc(r.avaliador)}</b><small>${esc(dataBR(r.data_avaliacao||f?.data_avaliacao))} · ${esc(f?.formulario_avaliacao||r.tipo_formulario||'Geral')}</small><details><summary>Critério ${esc(r.numero_criterio)}</summary>${esc(r.criterio_titulo)}</details><p>${esc(r.parecer)}</p>${r.monday_item_id?`<a target="_blank" rel="noopener" href="https://anima-educacao.monday.com/boards/18414801798/pulses/${encodeURIComponent(r.monday_item_id)}">Abrir resposta na Monday</a>`:''}</article>`}).join('')||'<p>Nenhum parecer encontrado.</p>'}</div>`;
  }
  function bindParecer(){const apply=()=>{pf.q=$('uc19pq').value;pf.a=$('uc19pa').value;pf.c=$('uc19pc').value;pf.size=Number($('uc19ps').value);pf.page=0;renderPainel();};if(!$('uc19apply'))return;$('uc19apply').onclick=apply;for(const id of ['uc19pa','uc19pc','uc19ps'])$(id).onchange=apply;$('uc19pq').onkeydown=e=>{if(e.key==='Enter')apply();};$('uc19prev').onclick=()=>{pf.page--;renderPainel();};$('uc19next').onclick=()=>{pf.page++;renderPainel();};}
  function dataBR(v){if(!v)return '—';if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v.split('-').reverse().join('/');const d=new Date(v);return Number.isNaN(+d)?String(v):d.toLocaleString('pt-BR',{timeZone:'America/Bahia'});}
  function renderAtivos(fs){const el=$('uc19ativos');if(el)el.textContent=fs.filter(e=>e.value).map(e=>campos[e.dataset.filtro]+': '+e.value).join(' · ')||'Nenhum filtro geral ativo';}
  function pendencias(){const rows=ucs.filter(u=>u.forms<u.totalUas).sort((a,b)=>(b.totalUas-b.forms)-(a.totalUas-a.forms));return `<section class="v221-section"><h2>UCs com pendências de Forms</h2><p>${rows.length} UCs · ${rows.reduce((n,u)=>n+u.totalUas-u.forms,0)} UAs sem resposta</p><div class="uc19-pending">${rows.map(u=>`<details><summary>${esc(u.nome)} — ${u.totalUas-u.forms} sem Forms</summary>${u.linhas.filter(l=>l.raw.tem_resposta_forms!=='Sim').map(l=>`<p>${esc(l.raw.codigo_ua)} · ${esc(l.raw.dias_sem_resposta??'—')} dias · ${esc(l.raw.revisor_validador||'Não informado')}</p>`).join('')}</details>`).join('')||'Nenhuma pendência'}</div></section>`;}
  function exportar(){if(!window.XLSX)return alert('Excel indisponível');const w=XLSX.utils.book_new();const add=(name,rows)=>{const sh=XLSX.utils.json_to_sheet(rows.length?rows:[{Situação:'Sem registros'}]);sh['!autofilter']={ref:sh['!ref']};sh['!cols']=Object.keys(rows[0]||{Situação:''}).map(k=>({wch:Math.min(45,Math.max(16,k.length+2))}));XLSX.utils.book_append_sheet(w,sh,name);};const ids=new Set(recorte.map(r=>String(r.monday_item_validacao)));const f=formularios.filter(r=>ids.has(String(r.validacao_material_item_id)));const ok=recorte.filter(apta);add('Resumo Executivo',[{UCs:ucs.length,'UAs validadas':recorte.length,'Com Forms':recorte.filter(r=>r.tem_resposta_forms==='Sim').length,'Sem Forms':recorte.filter(r=>r.tem_resposta_forms!=='Sim').length,'Avaliações completas':ok.length,'Média geral':num(media(ok.map(r=>r.media_qualidade))),...Object.fromEntries(INDICADORES.map((d,i)=>[d.id,num(media(ok.map(r=>r[`indicador_${i+1}_score`])))]))}]);add('Indicadores por UC',ordenadas().map(u=>({UC:u.nome,'UAs':u.totalUas,'Com Forms':u.forms,'Sem Forms':u.totalUas-u.forms,'Avaliadas':u.uasAvaliadas,'Média':num(u.nota),'Classificação':conceito(u.nota)||'Não avaliada',...Object.fromEntries(u.porIndicador.map((v,i)=>['I'+(i+1),num(v)]))})));add('Detalhamento por UA',recorte.map(r=>({Semestre:r.semestre_oferta,UC:r.codigo_uc,UA:r.codigo_ua,Unidade:r.nome_ua_exibicao,Gestor:r.gestor_validacao_nq,Revisor:r.revisor_validador,Validação:dataBR(r.data_validacao),Forms:r.tem_resposta_forms,Respostas:r.total_respostas,Qualidade:num(r.media_qualidade),Monday:r.link_monday,...Object.fromEntries(INDICADORES.map((d,i)=>[d.id,num(r[`indicador_${i+1}_score`])]))})));add('Histórico Forms',f);add('Pareceres dos professores',pareceresRaw);add('Base técnica e inconsistências',recorte.map(r=>({...r,conferir_gestor_revisor:!!r.gestor_validacao_nq&&r.gestor_validacao_nq===r.revisor_validador})));XLSX.writeFile(w,'Indicadores_UC.xlsx');}

  function renderVisoesExecutivasV223() {
    const alvo = document.getElementById("ucxV22Executive");
    if (!alvo) return;
    alvo.innerHTML = pendencias() + renderResultadoAmostraV223() + renderPadroesV223();
  }

  function renderPainel() {
    const el = $("ucxPainel");
    if (!el) return;
    el.innerHTML = vista === "comparativo"
      ? renderComparativo()
      : vista === "respostas"
        ? renderRespostas()
        : (selecionada === null ? renderGeral() : renderDetalhe(ucs.find(u => u.cod === selecionada)));
    if(vista === "respostas") bindParecer();
    if (vista === "uc" && selecionada !== null) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.textContent = "Limpar seleção · Visão geral";
      btn.style.margin = "12px 24px";
      btn.onclick = () => { selecionada = null; render(); };
      el.prepend(btn);
    }
  }

  function render() {
    renderResumo();
    renderRanking();
    renderPainel();
  }

  function ligarEventos() {
    if (eventosLigados) return;
    eventosLigados = true;
    for(const [id,k] of [["ucxExc","exc"],["ucxOti","oti"],["ucxSuf","suf"]]) if($(id)) $(id).value=cortes[k];

    $("ucxBusca")?.addEventListener("input", e => { busca = e.target.value; renderRanking(); });
    if ($("ucxOrdem")) {
      $("ucxOrdem").innerHTML = '<option value="nota">Nota final</option>' + INDICADORES.map((ind, j) => `<option value="${j}">${ind.id} · ${esc(ind.curto)}</option>`).join("");
      $("ucxOrdem").addEventListener("change", e => { ordem = e.target.value; render(); });
    }
    document.querySelectorAll("[data-ucx-view]").forEach(btn => btn.addEventListener("click", () => {
      vista = btn.dataset.ucxView;
      document.querySelectorAll("[data-ucx-view]").forEach(b => b.classList.toggle("active", b === btn));
      renderPainel();
    }));
    $("ucxApplyCuts")?.addEventListener("click", () => {
      const next = { exc: Number($("ucxExc").value), oti: Number($("ucxOti").value), suf: Number($("ucxSuf").value) };
      if (!(next.exc<=1 && next.exc>next.oti && next.oti>next.suf && next.suf>=0)) return alert("Informe limites crescentes entre 0 e 1.");
      cortes=next; try { localStorage.setItem("bi.uc.cortes.v1",JSON.stringify(cortes)); } catch (_) {}
      render(); renderVisoesExecutivasV223();
    });
  }

  let base=[], formularios=[], pareceres=[], recorte=[], avisos=[];
  const campos={semestre_oferta:'Semestre',matriz_oferta:'Matriz',esteira_producao:'Esteira',bloco:'Bloco',area_cine:'Área CINE',gestor_validacao_nq:'Gestor',revisor_validador:'Revisor',tem_resposta_forms:'Forms',situacao_qualidade:'Qualidade',codigo_uc:'Código UC',codigo_ua:'Código UA',formulario_referencia:'Formulário',faixa_tempo_sem_resposta:'Tempo sem Forms',situacao_cadastral_forms:'Categoria Forms',multiplas_respostas:'Múltiplas respostas'};
  const valor=(r,k)=>String(r[k]??'Não informado');
  const apta=r=>r.possui_pontuacao_completa===true && r.media_qualidade!=null && Number.isFinite(Number(r.media_qualidade)) && INDICADORES.every((_,i)=>r[`indicador_${i+1}_score`]!=null && [0.5,0.8,1].includes(Number(r[`indicador_${i+1}_score`])));
  async function todas(t,k){let out=[];for(let i=0;;){let consulta=window.biSupabase.from(t).select('*');for(const campo of [].concat(k)) consulta=consulta.order(campo);const {data,error}=await consulta.range(i,i+499);if(error)throw error;if(!data?.length)return out;out.push(...data);i+=data.length;if(data.length<500)return out;}}
  function montarFiltros(){const el=$('ucxFilters');el.innerHTML=Object.entries(campos).map(([k,l])=>`<label>${l}<select data-filtro="${k}" style="display:block;max-width:220px"><option value="">Todos</option>${[...new Set(base.map(r=>valor(r,k)))].sort().map(v=>`<option>${esc(v)}</option>`).join('')}</select></label>`).join('')+'<button id="ucxLimpar">Limpar filtros</button><button id="ucxExportar">Exportar Excel</button>';el.querySelectorAll('select').forEach(e=>e.onchange=aplicarFiltros);$('ucxLimpar').onclick=()=>{el.querySelectorAll('select').forEach(e=>e.value='');$('ucxBusca').value=busca='';pf={q:'',a:'',c:'',size:25,page:0};aplicarFiltros();};$('ucxExportar').onclick=exportar;}
  function aplicarFiltros(){selecionada=null;const fs=[...$('ucxFilters').querySelectorAll('select')];recorte=base.filter(r=>fs.every(e=>!e.value||valor(r,e.dataset.filtro)===e.value)&&(!busca||[r.codigo_uc,r.codigo_ua,r.nome_uc_exibicao,r.nome_ua_exibicao].join(' ').toLowerCase().includes(busca.toLowerCase())));const g=new Map();for(const r of recorte){const k=JSON.stringify([r.semestre_oferta,r.codigo_uc||r.id_titulo]);if(!g.has(k))g.set(k,[]);g.get(k).push(r);}ucs=[...g].map(([cod,rs])=>{const ok=rs.filter(apta),scores=INDICADORES.map((_,i)=>media(ok.map(r=>r[`indicador_${i+1}_score`])));return {cod,nome:(rs[0].nome_uc_exibicao||rs[0].codigo_uc)+" · "+(rs[0].semestre_oferta||"Sem semestre"),totalUas:rs.length,uasAvaliadas:ok.length,uasNaoAvaliadas:rs.length-ok.length,forms:rs.filter(r=>r.tem_resposta_forms==='Sim').length,porIndicador:scores,nota:media(ok.map(r=>r.media_qualidade)),linhas:rs.map(r=>({ua:String(r.monday_item_validacao),raw:r,avaliador:r.avaliador_referencia,data:r.data_avaliacao_referencia,valores:INDICADORES.map((_,i)=>apta(r)?r[`indicador_${i+1}`]:null),scores:INDICADORES.map((_,i)=>apta(r)?r[`indicador_${i+1}_score`]:null)}))};});const ids=new Set(recorte.map(r=>String(r.monday_item_validacao)));const respostas=formularios.filter(r=>ids.has(String(r.validacao_material_item_id)));const fids=new Set(respostas.map(r=>String(r.monday_item_id)));pareceresRaw=pareceres.filter(r=>fids.has(String(r.monday_item_id)));criteriosRaw=recorte.filter(apta).map(r=>({...r,monday_item_id:r.monday_item_validacao}));const n=recorte.length,forms=recorte.filter(r=>r.tem_resposta_forms==='Sim').length,completas=recorte.filter(apta).length;const cards=[['UCs',ucs.length],['UAs validadas',n],['Com Forms',forms],['Sem Forms',n-forms],['Cobertura Forms',n?num(forms/n):'—'],['Avaliações completas',completas],['Forms sem pontuação',forms-completas],['Respostas Forms',recorte.reduce((s,r)=>s+Number(r.total_respostas||0),0)],['Representatividade',n?num(completas/n):'—'],['Categoria divergente',recorte.filter(r=>r.divergencia_categoria_forms===true).length]];$('ucxCoverage').innerHTML=cards.map(([k,v])=>`<article class="ucx-summary-neutral"><span>${k}</span><strong>${v}</strong></article>`).join('');renderAtivos(fs); $('ucxBasis').textContent=`Base de qualidade (UC e UA, equivalência pedagógica pendente): ${criteriosRaw.length} UAs de ${n}. Pareceres vinculados pelo ID da resposta. ${avisos.join(' · ')}`;if(!ucs.some(u=>u.cod===selecionada))selecionada=null;render();renderVisoesExecutivasV223();}
  function detalhesUA(uc){return `<div class="ucx-table-wrap"><table class="ucx-compare"><thead><tr><th>UA</th><th>Gestor</th><th>Revisor</th><th>Validação</th><th>Forms</th><th>Histórico</th></tr></thead><tbody>${uc.linhas.map(({raw:r})=>`<tr><td>${esc(r.codigo_ua)}<small>${esc(r.nome_ua_exibicao===r.codigo_ua?"":r.nome_ua_exibicao)}</small></td><td>${esc(r.gestor_validacao_nq)}</td><td>${esc(r.revisor_validador)}${r.revisor_validador&&r.revisor_validador===r.gestor_validacao_nq?"<small>Conferir vínculo</small>":""}</td><td>${esc(dataBR(r.data_validacao))}</td><td>${esc(r.situacao_qualidade)} · ${esc(r.total_respostas)} resposta(s)</td><td><details><summary>Ver respostas</summary>${formularios.filter(f=>String(f.validacao_material_item_id)===String(r.monday_item_validacao)).map(f=>`<p>${esc(dataBR(f.data_avaliacao))} · ${esc(f.avaliador)} · ${esc(f.formulario_avaliacao)} · ${num(f.media_indicadores)}</p>`).join('')||(avisos.includes('Histórico indisponível')?'Histórico indisponível':'Nenhuma resposta encontrada')}</details></td></tr>`).join('')}</tbody></table></div>`;}
  async function carregarDados() {
    if (carregando || carregado) return;
    carregando = true;
    atualizarFonte("Carregando dados reais", "Consultando Supabase...");
    if ($("ucxLista")) $("ucxLista").innerHTML = '<div class="ucx-empty">Carregando indicadores...</div>';
    if ($("ucxPainel")) $("ucxPainel").innerHTML = '<div class="ucx-empty">Carregando detalhes das UAs...</div>';

    try {
      if (!window.biSupabase) throw new Error("Cliente Supabase não disponível.");

      base = (await todas('vw_bi_indicadores_interface_autorizado','monday_item_validacao')).filter(r=>r.categoria_material==='Unidade de Aprendizagem' && r.status_validacao==='Validado');
      if(new Set(base.map(r=>r.monday_item_validacao)).size!==base.length) throw Error('IDs duplicados');
      try { formularios = await todas('vw_bi_indicadores_avaliacoes_autorizado','id'); } catch(e){ console.warn(e); avisos.push('Histórico indisponível'); }
      try { pareceres = await todas('vw_bi_indicadores_pareceres_autorizado',['monday_item_id','parecer_id']); } catch(e){ console.warn(e); avisos.push('Pareceres indisponíveis'); }
      montarFiltros(); carregado=true; aplicarFiltros();
      atualizarFonte('Dados reais', 'Monday → Supabase · '+(base.map(r=>r.ultima_sincronizacao_forms).filter(Boolean).sort().at(-1)||'sem data de Forms'));
      await carregarHistoricoSync();
      atualizarSeloDadosReais();
    } catch (erro) {
      console.error("Indicadores UC:", erro);
      atualizarFonte("Falha ao carregar", "Verifique acesso às views no Supabase");
      if ($("ucxLista")) $("ucxLista").innerHTML = `<div class="ucx-empty">Não foi possível carregar os indicadores.<br><small>${esc(erro?.message || erro)}</small></div>`;
      if ($("ucxPainel")) $("ucxPainel").innerHTML = '<div class="ucx-empty">Dados indisponíveis.</div>';
    } finally {
      carregando = false;
    }
  }

  function init() {
    if (!$("viewIndicadoresUC")) return;
    ligarEventos();

    const exec = $("ucxV22Executive");
    if (exec && !carregado) {
      exec.innerHTML = '<section class="v221-section"><div class="v221-empty">Carregando resultado da amostra e padrões recorrentes...</div></section>';
    }

    carregarDados();


    if (carregado) {
      
    }
  }

  window.inicializarIndicadoresUC = init;
})();

