(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const request = $('requestForm'), reset = $('resetForm');
  const show = (text, success = false) => {
    $('message').textContent = text;
    $('message').className = 'auth-message ' + (success ? 'success' : 'error');
    $('message').hidden = false;
  };
  const institutional = email => /^[^@\s]+@animaeducacao\.com\.br$/i.test(email || '');
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const incoming = hash.has('access_token') || hash.has('error') || hash.has('error_code') || query.has('code') || query.has('error') || query.has('error_code') || query.has('token_hash');
  let recoveryUser = null;
  if (!window.supabase || !window.BI_CONFIG) { show('Não foi possível carregar a conexão. Recarregue a página.'); return; }
  // Isolate recovery sessions from the ordinary BI login session.
  const client = window.supabase.createClient(BI_CONFIG.SUPABASE_URL, BI_CONFIG.SUPABASE_PUBLISHABLE_KEY, {
    auth: { storageKey: 'bi-password-recovery-v1', persistSession: false, autoRefreshToken: false, detectSessionInUrl: true, flowType: 'implicit' }
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && incoming && institutional(session?.user?.email)) {
      recoveryUser = session.user.id;
      request.hidden = true;
      reset.hidden = false;
      $('heading').textContent = 'Redefinir senha';
      $('description').textContent = 'Crie uma nova senha para sua conta institucional.';
      $('message').hidden = true;
      history.replaceState(null, '', location.pathname);
    }
  });
  if (!incoming) request.hidden = false;
  else {
    $('description').textContent = 'Validando o link de recuperação...';
    client.auth.getSession().then(() => {
      if (!recoveryUser) {
        $('description').textContent = 'Solicite um novo link de recuperação.';
        show('Link inválido, expirado ou não reconhecido.');
        history.replaceState(null, '', location.pathname);
        request.hidden = false;
      }
    }).catch(() => { show('Não foi possível validar o link. Solicite outro.'); request.hidden = false; });
  }
  request.addEventListener('submit', async event => {
    event.preventDefault();
    const email = $('email').value.trim().toLowerCase();
    if (!institutional(email)) { show('Use seu e-mail @animaeducacao.com.br.'); return; }
    const button = request.querySelector('button'); button.disabled = true;
    try {
      const {error} = await client.auth.resetPasswordForEmail(email, {redirectTo: new URL('recuperar-senha.html', location.href).href});
      if (error && error.status !== 400 && error.status !== 404) throw error;
      show('Se a conta estiver cadastrada, você receberá um link. Confira também o spam.', true);
    } catch (_) { show('Não foi possível solicitar a recuperação agora. Aguarde e tente novamente.'); }
    finally { button.disabled = false; }
  });
  reset.addEventListener('submit', async event => {
    event.preventDefault();
    const password = $('password').value;
    if (!recoveryUser || password.length < 8 || password !== $('confirm').value) { show('Confira a senha e a confirmação. Use pelo menos 8 caracteres.'); return; }
    const button = reset.querySelector('button'); button.disabled = true;
    try {
      const {data, error} = await client.auth.getUser();
      if (error || data?.user?.id !== recoveryUser || !institutional(data.user.email)) throw new Error('Sessão inválida');
      const result = await client.auth.updateUser({password});
      if (result.error) throw result.error;
      recoveryUser = null; reset.reset(); reset.hidden = true;
      $('heading').textContent = 'Senha atualizada';
      $('description').textContent = 'Volte à tela de login e entre com a nova senha.';
      show('Senha atualizada com sucesso.', true);
      await client.auth.signOut({scope:'local'}).catch(() => {});
    } catch (_) { show('Não foi possível atualizar a senha. Verifique os requisitos ou solicite um novo link.'); }
    finally { button.disabled = false; }
  });
})();
