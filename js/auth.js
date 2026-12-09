(function () {
  "use strict";

  const paginas = new Set(["priorizacao","planejamento","projeto-qualidade","reuniao-nq","operacao","ajustes","equipe"]);
  window.biAcessoRestrito = false;
  const mapa = {resumo:'resumo_executivo',resultados:'resultados_alcancados','indicadores-uc':'indicadores', 'reuniao-nq':'reuniao_nq',operacao:'operacoes',ajustes:'ajustes',equipe:'banco_professores','gestores-materiais':'gestores',certificados:'certificados',priorizacao:'priorizacao_diaria',planejamento:'planejamento','projeto-qualidade':'projeto_qualidade','grafico-operacional':'grafico_operacional','dias-validacao':'dias_validacao',historico:'historico'};
  window.biPerfil = null;
  const permitidas = new Set();
  window.biPaginaPermitida = nome => permitidas.has(nome);
  window.biFonte = (original, autorizada) => window.biPerfil === 'analista' ? autorizada : original;
  function negar(mensagem) {
    const url = new URL('acesso-negado.html', location.href);
    url.searchParams.set('motivo', mensagem);
    location.replace(url.toString());
    return null;
  }
  let verificacao;
  window.biVerificarAcesso = () => verificacao ||= protegerDashboard();

  function dominioPermitido(email) {
    const dominio = String(email || "")
      .toLowerCase()
      .split("@")
      .pop();

    return window.BI_CONFIG
      .DOMINIOS_PERMITIDOS
      .includes(dominio);
  }

  function redirecionarParaLogin() {
    const login = new URL("login.html", window.location.href);
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname.endsWith("/projetos.html") && params.get("pq_evidence_path")) {
      login.searchParams.set("retorno", `projetos.html${window.location.search}`);
    }
    window.location.replace(login.toString());
  }

  async function protegerDashboard() {
    const { data, error } =
      await window.biSupabase.auth.getSession();

    if (error || !data?.session) {
      redirecionarParaLogin();
      return null;
    }

    const resposta = await window.biSupabase.auth.getUser();
    if (resposta.error || !resposta.data?.user) { redirecionarParaLogin(); return null; }
    const user = resposta.data.user;

    if (!dominioPermitido(user.email)) {
      await window.biSupabase.auth.signOut();
      redirecionarParaLogin();
      return null;
    }

    const [perfil, permissao] = await Promise.all([
      window.biSupabase.rpc('bi_perfil_atual'),
      window.biSupabase.rpc('bi_acesso_restrito_nq')
    ]);
    if (perfil.error || permissao.error) return negar('Não foi possível verificar as permissões.');
    if (!['admin','analista'].includes(perfil.data)) return negar('Seu acesso ao BI não está habilitado.');
    const respostas = await Promise.all(Object.entries(mapa).map(async ([pagina,recurso]) => {
      const r = await window.biSupabase.rpc('bi_pode_visualizar',{p_recurso:recurso});
      return {pagina,...r};
    }));
    if (respostas.some(r => r.error)) return negar('Não foi possível verificar as abas autorizadas.');
    window.biPerfil = perfil.data;
    window.biAcessoRestrito = perfil.data === 'admin' && permissao.data === true;
    respostas.forEach(r => {
      if (r.data === true && (!paginas.has(r.pagina) || window.biAcessoRestrito)) permitidas.add(r.pagina);
    });
    if (!permitidas.has('resumo')) return negar('Acesso ao Resumo Executivo não autorizado.');
    const arquivo = location.pathname.split('/').pop();
    if (['projetos.html','importar.html'].includes(arquivo) && !permitidas.has('projeto-qualidade')) {
      location.replace('index.html#resumo'); return null;
    }
    document.documentElement.classList.toggle('bi-acesso-restrito',window.biAcessoRestrito);
    document.documentElement.dataset.biPerfilAtivo = perfil.data;
    document.querySelectorAll('.nav [data-view], .page-view[data-page]').forEach(el => {
      el.classList.toggle('bi-nao-autorizado',!permitidas.has(el.dataset.view || el.dataset.page));
    });
    document.querySelectorAll('.nav a[href="projetos.html"]').forEach(el => el.classList.toggle('bi-nao-autorizado',!permitidas.has('projeto-qualidade')));
    document.querySelectorAll('body small[data-bi-perfil]').forEach(el => el.textContent = perfil.data === 'admin' ? 'Admin' : 'Analista');
    document.documentElement.classList.add('bi-autorizado');
    const nome =
      user.user_metadata?.nome ||
      user.user_metadata?.full_name ||
      user.email?.split("@")[0] ||
      "Usuário";

    document
      .querySelectorAll("[data-user-name]")
      .forEach(
        el => el.textContent = nome
      );

    return user;
  }

  async function sair() {
    await window.biSupabase.auth.signOut();
    window.location.replace("login.html");
  }

  window.protegerDashboard = window.biVerificarAcesso;
  window.sairBI = sair;

})();
