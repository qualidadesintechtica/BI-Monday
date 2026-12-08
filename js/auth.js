(function () {
  "use strict";

  const paginas = new Set(["priorizacao","planejamento","projeto-qualidade","reuniao-nq","operacao","ajustes","equipe"]);
  window.biAcessoRestrito = false;
  window.biPaginaPermitida = nome => !paginas.has(nome) || window.biAcessoRestrito;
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

    const permissao = await window.biSupabase.rpc("bi_acesso_restrito_nq");
    window.biAcessoRestrito = !permissao.error && permissao.data === true;
    if (permissao.error) console.error("Falha na autorização NQ", permissao.error);
    document.documentElement.classList.toggle("bi-acesso-restrito", window.biAcessoRestrito);
    if (!window.biAcessoRestrito && location.pathname.endsWith("/projetos.html")) {
      location.replace("index.html#resumo"); return null;
    }
    if (window.biAcessoRestrito) document.documentElement.classList.add("bi-acesso-restrito");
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
