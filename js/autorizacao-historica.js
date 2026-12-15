(function () {
  'use strict';
  const client = window.biSupabase;
  const panel = document.getElementById('pr-historical');
  const check = document.getElementById('pr-historical-confirm');
  const button = document.getElementById('pr-historical-submit');
  const result = document.getElementById('pr-historical-result');
  const email = 'ligia.neta@animaeducacao.com.br';
  let eligible = false, busy = false, done = false, generation = 0;
  function update() { button.disabled = !eligible || busy || done || !check.checked; }
  async function verify() {
    const token = ++generation;
    eligible = false; panel.hidden = true; update();
    try {
      const {data, error} = await client.auth.getUser();
      if (error || data.user?.email?.toLowerCase() !== email || token !== generation) return;
      const [bi, pr] = await Promise.all([client.rpc('bi_eh_admin'), client.rpc('nq_priorizacao_acesso_estado')]);
      if (token !== generation || bi.error || pr.error || bi.data !== true || pr.data?.admin_autorizado !== true) return;
      eligible = true; panel.hidden = false; update();
    } catch (_) { /* fail closed */ }
  }
  check.addEventListener('change', update);
  button.addEventListener('click', async () => {
    if (!eligible || busy || done || !check.checked) return;
    if (!window.confirm('Autorizar definitivamente as quatro evidências listadas?')) return;
    busy = true; update(); result.textContent = 'Validando autorização no Supabase…';
    try {
      const {data, error} = await client.rpc('nq_priorizacao_autorizar_recuperacao_historica');
      if (error) throw Error(error.message);
      if (data?.sucesso !== true || data.total_autorizado !== 4) throw Error('Resposta inesperada. Confira o banco antes de repetir.');
      done = true; check.checked = false; check.disabled = true;
      result.textContent = 'Autorização concluída: 4 evidências. Responsável: ' + data.autorizador + '. O registro das entregas será conferido separadamente.';
    } catch (e) { result.textContent = 'Autorização não confirmada: ' + e.message + '. Se a conexão falhou, confira o banco antes de repetir.'; }
    finally { busy = false; update(); }
  });
  client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') { ++generation; eligible = false; panel.hidden = true; check.checked = false; result.textContent = ''; update(); }
    else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') setTimeout(verify, 0);
  });
  verify();
})();
