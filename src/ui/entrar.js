// Ecrãs de entrada: "Ligar ao Supabase" (endereço e chave) e "Entrar" (código de 6 dígitos por email).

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

function mensagemEnvio(error) {
  const m = String(error?.message ?? '');
  if (/security purposes|rate limit|too many/i.test(m)) return 'Já foi pedido um código há pouco. Espere um minuto e tente outra vez.';
  if (/signups? not allowed|not allowed for otp/i.test(m)) return 'Este email não tem acesso.';
  if (/email/i.test(m) && /invalid/i.test(m)) return 'Este email não parece válido.';
  return 'Não foi possível enviar o código. Confirme a ligação à internet e tente outra vez.';
}

function mensagemCodigo(error) {
  const m = String(error?.message ?? '');
  if (/fetch|network|load failed/i.test(m)) return 'Sem ligação à internet. Tente outra vez quando houver rede.';
  return 'Código errado ou expirado. Confirme os 6 dígitos ou peça outro código.';
}

const ESPERA_REENVIO = 60; // segundos

function esperarParaReenviar(botao) {
  let falta = ESPERA_REENVIO;
  const mostrar = () => { botao.textContent = falta > 0 ? `Enviar outra vez (${falta} s)` : 'Enviar outra vez'; };
  botao.disabled = true;
  mostrar();
  clearInterval(botao._espera);
  botao._espera = setInterval(() => {
    falta -= 1;
    if (!botao.isConnected) { clearInterval(botao._espera); return; }
    mostrar();
    if (falta <= 0) { clearInterval(botao._espera); botao.disabled = false; }
  }, 1000);
}

// auth: cliente.auth do supabase-js. Resolve quando há sessão; rejeita com 'mudar-ligacao'.
export function mostrarEntrar(raiz, auth) {
  return new Promise((resolver, rejeitar) => {
    pedirEmail('');

    function pedirEmail(anterior) {
      const el = caixa(raiz, `
        <h1>Entrar</h1>
        <p class="explica">Enviamos um código de 6 dígitos para o seu email.</p>
        <form novalidate>
          <p class="alerta" role="alert"></p>
          <div class="campo">
            <label for="entrar-email">Email</label>
            <input id="entrar-email" name="email" type="email" inputmode="email" autocomplete="email"
              autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" required>
          </div>
          <button class="botao" type="submit">Enviar código</button>
        </form>
        <div class="secundarias"><button class="ligacao" type="button" data-mudar>Mudar a ligação ao Supabase</button></div>`);
      const form = el.querySelector('form');
      const alerta = el.querySelector('[role="alert"]');
      const botao = form.querySelector('button[type="submit"]');
      form.email.value = anterior;
      el.querySelector('[data-mudar]').addEventListener('click', () => rejeitar(new Error('mudar-ligacao')));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = form.email.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          alerta.textContent = 'Escreva um email completo, como nome@exemplo.pt.';
          form.email.focus();
          return;
        }
        alerta.textContent = '';
        ocupado(botao, true);
        try {
          const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
          if (error) throw error;
          pedirCodigo(email);
        } catch (erro) {
          alerta.textContent = mensagemEnvio(erro);
          ocupado(botao, false);
        }
      });
      form.email.focus({ preventScroll: true });
    }

    function pedirCodigo(email) {
      const el = caixa(raiz, `
        <h1>Introduzir o código</h1>
        <p class="explica">Enviámos um código para <b></b>. Pode demorar um minuto a chegar.</p>
        <form novalidate>
          <p class="alerta" role="alert"></p>
          <div class="campo">
            <label for="entrar-codigo">Código</label>
            <input id="entrar-codigo" class="codigo" name="codigo" type="text" inputmode="numeric" pattern="[0-9]{6}"
              maxlength="6" autocomplete="one-time-code" enterkeyhint="go" required>
          </div>
          <button class="botao" type="submit">Entrar</button>
        </form>
        <div class="secundarias">
          <button class="ligacao" type="button" data-outro>Usar outro email</button>
          <button class="ligacao" type="button" data-reenviar>Enviar outra vez</button>
        </div>`);
      el.querySelector('.explica b').textContent = email;
      const form = el.querySelector('form');
      const alerta = el.querySelector('[role="alert"]');
      const botao = form.querySelector('button[type="submit"]');
      const campo = form.codigo;
      let aVerificar = false;

      async function verificar() {
        const token = campo.value.replace(/\D/g, '');
        if (token.length !== 6) { alerta.textContent = 'O código tem 6 dígitos.'; return; }
        if (aVerificar) return;
        aVerificar = true;
        alerta.textContent = '';
        ocupado(botao, true);
        try {
          const { data, error } = await auth.verifyOtp({ email, token, type: 'email' });
          if (error || !data?.session) throw error ?? new Error('sem sessão');
          resolver(data.session);
        } catch (erro) {
          alerta.textContent = mensagemCodigo(erro);
          ocupado(botao, false);
          campo.select();
        } finally {
          aVerificar = false;
        }
      }

      // Só dígitos; aos 6 entra logo (o iPhone preenche o código a partir do email).
      campo.addEventListener('input', () => {
        const limpo = campo.value.replace(/\D/g, '').slice(0, 6);
        if (limpo !== campo.value) campo.value = limpo;
        if (limpo.length === 6) verificar();
      });
      form.addEventListener('submit', (e) => { e.preventDefault(); verificar(); });
      el.querySelector('[data-outro]').addEventListener('click', () => pedirEmail(email));
      const reenviar = el.querySelector('[data-reenviar]');
      reenviar.addEventListener('click', async () => {
        ocupado(reenviar, true);
        const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: true } }).catch((x) => ({ error: x }));
        alerta.textContent = error ? mensagemEnvio(error) : '';
        ocupado(reenviar, false);
        if (!error) esperarParaReenviar(reenviar);
      });
      // O código acabou de ser enviado: só se pede outro passado um minuto.
      esperarParaReenviar(reenviar);
      campo.focus({ preventScroll: true });
    }
  });
}
