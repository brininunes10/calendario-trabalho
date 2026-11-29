// Ecrãs de entrada: "Ligar ao Supabase" (endereço e chave) e "Entrar" (e-mail e palavra-passe).

const SIMBOLO = '<img class="simbolo" src="icones/icone.svg" alt="" width="52" height="52">';

function caixa(raiz, html) {
  raiz.innerHTML = `<main class="entrada"><div class="entrada-caixa vidro">${SIMBOLO}${html}</div></main>`;
  return raiz.querySelector('.entrada-caixa');
}

function ocupado(botao, sim) {
  botao.disabled = sim;
  botao.setAttribute('aria-busy', String(sim));
}

// Valida e normaliza { url, chave }; devolve null se não servir.
export function configValida(c) {
  const url = String(c?.url ?? '').trim().replace(/\/+$/, '');
  const chave = String(c?.chave ?? '').trim();
  if (!/^https:\/\/[^\s/]+/.test(url) || !chave) return null;
  return { url, chave };
}

export function mostrarLigar(raiz, { erro = '' } = {}) {
  return new Promise((resolver) => {
    const el = caixa(raiz, `
      <h1>Ligar ao Supabase</h1>
      <p class="explica">Endereço e chave pública do projeto. Ficam guardados só neste aparelho.</p>
      <form novalidate>
        <p class="alerta" role="alert"></p>
        <div class="campo">
          <label for="ligar-url">Endereço do projeto</label>
          <input id="ligar-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="none"
            autocorrect="off" spellcheck="false" placeholder="https://abcd.supabase.co" enterkeyhint="next" required
            aria-describedby="ligar-url-ajuda">
          <span class="ajuda" id="ligar-url-ajuda">Começa por https://</span>
        </div>
        <div class="campo">
          <label for="ligar-chave">Chave pública</label>
          <input id="ligar-chave" name="chave" type="text" autocomplete="off" autocapitalize="none" autocorrect="off"
            spellcheck="false" enterkeyhint="go" required aria-describedby="ligar-chave-ajuda">
          <span class="ajuda" id="ligar-chave-ajuda">No Supabase: Project Settings › API › anon public.</span>
        </div>
        <button class="botao" type="submit">Ligar</button>
      </form>
      <div class="secundarias"><a class="ligacao" href="?demo">Ver com dados de exemplo</a></div>`);
    const form = el.querySelector('form');
    const alerta = el.querySelector('[role="alert"]');
    alerta.textContent = erro;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = configValida({ url: form.url.value, chave: form.chave.value });
      if (!c) {
        alerta.textContent = !form.chave.value.trim() && /^https:\/\//.test(form.url.value.trim())
          ? 'Falta a chave pública.'
          : 'O endereço tem de começar por https:// (por exemplo, https://abcd.supabase.co).';
        return;
      }
      resolver(c);
    });
  });
}

function mensagemEntrada(error) {
  const m = String(error?.message ?? '');
  if (/fetch|network|load failed|timeout/i.test(m)) return 'Sem ligação. Tente outra vez quando tiver rede.';
  if (/email not confirmed/i.test(m) || error?.code === 'email_not_confirmed') {
    return 'A conta ainda não está confirmada. Confirme-a no painel do Supabase.';
  }
  if (/invalid login|invalid credentials|invalid_credentials/i.test(m) || error?.code === 'invalid_credentials') {
    return 'E-mail ou palavra-passe errados.';
  }
  if (/rate limit|too many|security purposes/i.test(error?.message ?? '') || error?.status === 429) {
    return 'Demasiadas tentativas seguidas. Espere um minuto e tente outra vez.';
  }
  return m ? `Não foi possível entrar. Tente outra vez. (Detalhe técnico: ${m})` : 'Não foi possível entrar. Tente outra vez.';
}

// auth: cliente.auth do supabase-js. Resolve quando há sessão; rejeita com 'mudar-ligacao'.
export function mostrarEntrar(raiz, auth) {
  return new Promise((resolver, rejeitar) => {
    const el = caixa(raiz, `
      <h1>Entrar</h1>
      <p class="explica">Use o e-mail e a palavra-passe da sua conta.</p>
      <form novalidate>
        <p class="alerta" role="alert"></p>
        <div class="campo">
          <label for="entrar-email">E-mail</label>
          <input id="entrar-email" name="email" type="email" inputmode="email" autocomplete="username"
            autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" required>
        </div>
        <div class="campo">
          <label for="entrar-senha">Palavra-passe</label>
          <div class="campo-senha">
            <input id="entrar-senha" name="password" type="password" autocomplete="current-password"
              autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" required>
            <button class="olho" type="button" aria-label="Mostrar palavra-passe" aria-pressed="false">Mostrar</button>
          </div>
        </div>
        <button class="botao" type="submit">Entrar</button>
      </form>
      <div class="secundarias"><button class="ligacao" type="button" data-mudar>Mudar a ligação ao Supabase</button></div>`);
    const form = el.querySelector('form');
    const alerta = el.querySelector('[role="alert"]');
    const botao = form.querySelector('button[type="submit"]');
    const olho = el.querySelector('.olho');
    el.querySelector('[data-mudar]').addEventListener('click', () => rejeitar(new Error('mudar-ligacao')));
    olho.addEventListener('click', () => {
      const ver = form.password.type === 'password';
      form.password.type = ver ? 'text' : 'password';
      // O texto visível e o nome ficam iguais (WCAG 2.5.3); o estado diz-se com aria-pressed.
      olho.setAttribute('aria-pressed', String(ver));
    });
    let aEntrar = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (aEntrar) return;
      const email = form.email.value.trim();
      const password = form.password.value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        alerta.textContent = 'Escreva um e-mail completo, como nome@exemplo.pt.';
        form.email.focus();
        return;
      }
      if (!password) {
        alerta.textContent = 'Escreva a palavra-passe.';
        form.password.focus();
        return;
      }
      aEntrar = true;
      alerta.textContent = '';
      ocupado(botao, true);
      try {
        const { data, error } = await auth.signInWithPassword({ email, password });
        if (error || !data?.session) throw error ?? new Error('sem sessão');
        resolver(data.session);
      } catch (erro) {
        alerta.textContent = mensagemEntrada(erro);
        ocupado(botao, false);
        aEntrar = false;
        // O botão esteve desativado: o foco volta à palavra-passe, pronta a escrever outra vez.
        form.password.select();
      }
    });
    form.email.focus({ preventScroll: true });
  });
}
