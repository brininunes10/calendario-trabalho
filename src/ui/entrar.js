// Ecrãs de entrada: "Ligar ao Supabase" (endereço e chave); "Entrar", "Criar conta" e "Recuperar a
// palavra-passe" (spec 7.1); "Nova palavra-passe" (depois de uma ligação de recuperação).
// Cada modo tem o seu <form>, para o gestor de palavras-passe do iPhone perceber o que é cada campo.

import { atribuicaoMealheiro } from './mealheiro.js';

const SIMBOLO = '<img class="simbolo" src="icones/icone.svg" alt="" width="52" height="52">';

function caixa(raiz, html) {
  raiz.innerHTML = `<main class="entrada"><div class="entrada-caixa vidro">${SIMBOLO}${html}${atribuicaoMealheiro('mealheiro-entrada')}</div></main>`;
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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const MIN_SENHA = 8;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ERRO_EMAIL = 'Escreva um e-mail completo, como nome@exemplo.pt.';

// Endereço da app para as ligações dos e-mails (sem ?… nem #…; sem index.html).
export const enderecoDaApp = () => new URL('./', location.href).href;

export function mostrarLigar(raiz, { erro = '', aviso = '' } = {}) {
  return new Promise((resolver) => {
    const el = caixa(raiz, `
      <h1>Ligar ao Supabase</h1>
      <p class="explica">Endereço e chave pública do projeto. Ficam guardados só neste aparelho.</p>
      <p class="aviso-ok" role="status"></p>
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
    el.querySelector('.aviso-ok').textContent = aviso;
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

// ---------- Mensagens de erro do Supabase Auth, em português ----------

const texto = (e) => String(e?.message ?? '');
const codigo = (e) => String(e?.code ?? '');

export function erroDeRedeAuth(e) {
  return globalThis.navigator?.onLine === false || e?.name === 'AuthRetryableFetchError'
    || /fetch|network|load failed|timeout/i.test(texto(e));
}
// O servidor da app não responde como devia (chave ou endereço errados, projeto em pausa, endereço
// que não existe): não é rede em baixo, nem palavra-passe errada, nem limite de pedidos.
export function erroDeLigacao(e) {
  if (!e || erroDeRedeAuth(e) || limite(e)) return false;
  const c = codigo(e);
  const t = texto(e);
  if (/invalid_credentials|email_not_confirmed|weak_password|user_already_exists|email_exists|signup_disabled/.test(c)) return false;
  return e.status === 401 || e.status === 404
    || /^(invalid_api_key|no_api_key)$/.test(c)
    || /invalid api key|no api key|apikey|project.*paus|enotfound|getaddrinfo|name not resolved/i.test(t);
}
const limite = (e) => e?.status === 429 || /^over_.*rate_limit$/.test(codigo(e)) || /rate limit|too many|security purposes/i.test(texto(e));
const detalhe = (inicio, e) => (texto(e) ? `${inicio} (Detalhe técnico: ${texto(e)})` : inicio);

// Palavra-passe recusada pelo servidor (regras em Authentication › Policies / Sign In).
function senhaFraca(e) {
  if (codigo(e) !== 'weak_password' && !/password should|weak/i.test(texto(e))) return null;
  if (e?.reasons?.includes?.('pwned') || /known to be weak|pwned|easy to guess/i.test(texto(e))) {
    return 'Esta palavra-passe é fácil de adivinhar. Escolha outra, mais longa.';
  }
  return 'O servidor pede uma palavra-passe mais forte. Use uma mais longa, com letras e números.';
}

const SEM_LIGACAO = 'Sem ligação. Tente outra vez quando tiver rede.';
const DEMASIADOS = 'Demasiados pedidos seguidos. Espere uns minutos e tente outra vez.';

function mensagemEntrada(error) {
  if (erroDeRedeAuth(error)) return SEM_LIGACAO;
  if (/email not confirmed/i.test(texto(error)) || codigo(error) === 'email_not_confirmed') {
    return 'A conta ainda não está confirmada. Abra a ligação que recebeu por e-mail.';
  }
  if (/invalid login|invalid credentials|invalid_credentials/i.test(texto(error)) || codigo(error) === 'invalid_credentials') {
    return 'E-mail ou palavra-passe errados.';
  }
  if (limite(error)) return 'Demasiadas tentativas seguidas. Espere um minuto e tente outra vez.';
  return detalhe('Não foi possível entrar. Tente outra vez.', error);
}

export function mensagemRegisto(error) {
  if (erroDeRedeAuth(error)) return SEM_LIGACAO;
  if (['user_already_exists', 'email_exists'].includes(codigo(error)) || /already registered|already exists/i.test(texto(error))) {
    return 'Já existe uma conta com este e-mail. Entre ou recupere a palavra-passe.';
  }
  if (codigo(error) === 'signup_disabled' || /signups? not allowed|signups? disabled/i.test(texto(error))) {
    return 'Neste momento não é possível criar contas.';
  }
  if (limite(error)) return DEMASIADOS;
  const fraca = senhaFraca(error);
  if (fraca) return fraca;
  // O envio de e-mails incluído no Supabase só chega à equipa do projeto (falta o SMTP próprio).
  if (codigo(error) === 'email_address_not_authorized') {
    return 'O servidor ainda não consegue enviar e-mails para este endereço. Fale com quem gere a app.';
  }
  if (codigo(error) === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(texto(error))) {
    return 'O servidor não aceitou este e-mail. Confirme se está bem escrito.';
  }
  return detalhe('Não foi possível criar a conta. Tente outra vez.', error);
}

export function mensagemNovaSenha(error) {
  if (erroDeRedeAuth(error)) return SEM_LIGACAO;
  if (codigo(error) === 'same_password' || /different from the old/i.test(texto(error))) {
    return 'A palavra-passe nova tem de ser diferente da anterior.';
  }
  const fraca = senhaFraca(error);
  if (fraca) return fraca;
  if (codigo(error) === 'reauthentication_needed' || /reauthenticat/i.test(texto(error))) {
    return 'Por segurança, termine a sessão, entre outra vez e repita.';
  }
  if (error?.name === 'AuthSessionMissingError' || error?.status === 401 || /session missing|not authenticated/i.test(texto(error))) {
    return 'A sessão terminou. Entre outra vez e repita.';
  }
  if (limite(error)) return DEMASIADOS;
  return detalhe('Não foi possível mudar a palavra-passe. Tente outra vez.', error);
}

// ---------- Campos de palavra-passe ----------

// Campo da palavra-passe; com mostrar, leva o botão Mostrar (que mostra todas as do formulário).
export function campoSenha(id, rotulo, autocomplete, { mostrar = false, ajuda = '', enter = 'go' } = {}) {
  const descr = ajuda ? ` aria-describedby="${id}-ajuda"` : '';
  const min = autocomplete === 'new-password' ? ` minlength="${MIN_SENHA}"` : '';
  const input = `<input id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" autocapitalize="none"
    autocorrect="off" spellcheck="false" enterkeyhint="${enter}" required${min}${descr}>`;
  return `<div class="campo">
    <label for="${id}">${rotulo}</label>
    ${mostrar ? `<div class="campo-senha">${input}<button class="olho" type="button" aria-label="Mostrar palavra-passe" aria-pressed="false">Mostrar</button></div>` : input}
    ${ajuda ? `<span class="ajuda" id="${id}-ajuda">${ajuda}</span>` : ''}
  </div>`;
}

// Campos "nova" e "confirmar" de uma palavra-passe nova (Criar conta, Nova palavra-passe, Definições).
export function camposSenhaNova(prefixo, rotulo = 'Palavra-passe') {
  return campoSenha(`${prefixo}-nova`, rotulo, 'new-password', { mostrar: true, ajuda: `Pelo menos ${MIN_SENHA} caracteres.`, enter: 'next' })
    + campoSenha(`${prefixo}-confirmar`, 'Confirmar a palavra-passe', 'new-password');
}

// Liga o botão Mostrar: o texto visível e o nome ficam iguais (WCAG 2.5.3); o estado vai no aria-pressed.
export function ligarOlho(form) {
  const olho = form.querySelector('.olho');
  olho?.addEventListener('click', () => {
    const ver = olho.getAttribute('aria-pressed') !== 'true';
    for (const i of form.querySelectorAll('input[autocomplete$="-password"]')) i.type = ver ? 'text' : 'password';
    olho.setAttribute('aria-pressed', String(ver));
  });
}

// Valida a palavra-passe nova e a confirmação; devolve { senha } ou { erro, campo }.
export function validarSenhaNova(nova, confirmacao) {
  if (nova.value.length < MIN_SENHA) return { erro: `A palavra-passe tem de ter pelo menos ${MIN_SENHA} caracteres.`, campo: nova };
  if (confirmacao.value !== nova.value) return { erro: 'As duas palavras-passe não são iguais.', campo: confirmacao };
  return { senha: nova.value };
}

// ---------- Entrar, Criar conta, Recuperar a palavra-passe ----------

const CAMPO_EMAIL = (id, enter = 'next') => `<div class="campo">
  <label for="${id}">E-mail</label>
  <input id="${id}" name="email" type="email" inputmode="email" autocomplete="username"
    autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="${enter}" required>
</div>`;

// "palavra-passe" não parte no hífen (o título e as explicações ficavam com "palavra-" no fim da linha).
const PP = '<span class="inteira">palavra-passe</span>';

const MODOS = {
  entrar: {
    titulo: 'Entrar',
    explica: `Use o e-mail e a ${PP} da sua conta.`,
    corpo: () => `${CAMPO_EMAIL('entrar-email')}
      ${campoSenha('entrar-senha', 'Palavra-passe', 'current-password', { mostrar: true })}
      <div class="esqueci"><button class="ligacao" type="button" data-modo="recuperar">Esqueci-me da palavra-passe</button></div>
      <button class="botao" type="submit">Entrar</button>`,
    rodape: '<p class="trocar">Ainda não tem conta? <button class="ligacao" type="button" data-modo="criar">Criar conta</button></p>',
  },
  criar: {
    titulo: 'Criar conta',
    explica: `Escreva o seu e-mail e escolha uma ${PP}.`,
    corpo: () => `${CAMPO_EMAIL('criar-email')}
      ${camposSenhaNova('criar')}
      <p class="privacidade">Os seus dados ficam guardados na UE e não são partilhados. Pode exportar ou apagar a conta nas Definições. <a href="privacidade.html">Aviso de privacidade</a></p>
      <button class="botao" type="submit">Criar conta</button>`,
    rodape: '<p class="trocar">Já tem conta? <button class="ligacao" type="button" data-modo="entrar">Entrar</button></p>',
  },
  recuperar: {
    titulo: `Recuperar a ${PP}`,
    explica: `Escreva o e-mail da conta. Vai receber uma ligação para escolher uma ${PP} nova.`,
    corpo: () => `${CAMPO_EMAIL('recuperar-email', 'send')}
      <button class="botao" type="submit">Enviar ligação</button>`,
    rodape: '<p class="trocar"><button class="ligacao" type="button" data-modo="entrar">Voltar a Entrar</button></p>',
  },
};

// auth: cliente.auth do supabase-js. Resolve com a sessão; rejeita com 'mudar-ligacao'.
// aviso: mensagem boa (por exemplo, "Conta confirmada"); erro: mensagem de erro, no modo Entrar.
export function mostrarEntrar(raiz, auth, { aviso = '', erro = '', ligacaoErrada = false } = {}) {
  return new Promise((resolver, rejeitar) => {
    let email = '';
    let ocupadoAgora = false;
    // A ligação a mudar só aparece quando o servidor configurado não responde como devia.
    let semServidor = ligacaoErrada;
    const verificar = (el, e) => {
      if (!erroDeLigacao(e)) return;
      semServidor = true;
      el.querySelector('.sem-servidor').hidden = false;
    };

    function abrirModo(modo, { focar = 'campo', aviso: av = '', erro: er = '' } = {}) {
      const m = MODOS[modo];
      const el = caixa(raiz, `
        <h1 tabindex="-1">${m.titulo}</h1>
        <p class="explica">${m.explica}</p>
        <p class="aviso-ok" role="status"></p>
        <form novalidate data-modo="${modo}">
          <p class="alerta" role="alert"></p>
          ${m.corpo()}
        </form>
        <div class="secundarias">${m.rodape}
          <div class="sem-servidor"${semServidor ? '' : ' hidden'}>
            <p class="explica">Não foi possível falar com o servidor desta app. Se a ligação estiver errada, pode mudá-la.</p>
            <button class="ligacao discreta" type="button" data-mudar>Mudar a ligação ao Supabase</button>
          </div>
        </div>`);
      const form = el.querySelector('form');
      const alerta = el.querySelector('[role="alert"]');
      const estadoOk = el.querySelector('.aviso-ok');
      alerta.textContent = er;
      estadoOk.textContent = av;
      form.email.value = email;
      form.email.addEventListener('input', () => { email = form.email.value.trim(); });
      ligarOlho(form);
      el.querySelector('[data-mudar]').addEventListener('click', () => rejeitar(new Error('mudar-ligacao')));
      for (const b of el.querySelectorAll('[data-modo]:not(form)')) {
        b.addEventListener('click', () => { if (!ocupadoAgora) abrirModo(b.dataset.modo, { focar: 'titulo' }); });
      }
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (ocupadoAgora) return;
        enviar(modo, el, form, alerta, estadoOk);
      });
      if (focar === 'titulo') el.querySelector('h1').focus({ preventScroll: true });
      else (email && form.querySelector('input[type="password"]') ? form.querySelector('input[type="password"]') : form.email).focus({ preventScroll: true });
    }

    async function pedir(botao, fn) {
      ocupadoAgora = true;
      ocupado(botao, true);
      try { return await fn(); } finally { ocupadoAgora = false; if (botao.isConnected) ocupado(botao, false); }
    }

    async function enviar(modo, el, form, alerta, estadoOk) {
      const botao = form.querySelector('button[type="submit"]');
      email = form.email.value.trim();
      alerta.textContent = '';
      estadoOk.textContent = '';
      if (!EMAIL_VALIDO.test(email)) {
        alerta.textContent = ERRO_EMAIL;
        form.email.focus();
        return;
      }

      if (modo === 'entrar') {
        const senha = form.querySelector('#entrar-senha');
        if (!senha.value) {
          alerta.textContent = 'Escreva a palavra-passe.';
          senha.focus();
          return;
        }
        const r = await pedir(botao, () => auth.signInWithPassword({ email, password: senha.value }).catch((e) => ({ error: e })));
        if (!r.error && r.data?.session) { resolver(r.data.session); return; }
        alerta.textContent = mensagemEntrada(r.error);
        verificar(el, r.error);
        // O botão esteve desativado: o foco volta à palavra-passe, pronta a escrever outra vez.
        senha.select();
        return;
      }

      if (modo === 'criar') {
        const v = validarSenhaNova(form.querySelector('#criar-nova'), form.querySelector('#criar-confirmar'));
        if (v.erro) { alerta.textContent = v.erro; v.campo.focus(); return; }
        const r = await pedir(botao, () => auth.signUp({ email, password: v.senha, options: { emailRedirectTo: enderecoDaApp() } })
          .catch((e) => ({ error: e })));
        // Com a confirmação ligada, o Supabase responde a um e-mail já registado como a um registo novo
        // (sem identidades e sem e-mail enviado), para não dizer quem tem conta. A app responde igual.
        // O erro "já registado" só chega com a confirmação desligada.
        if (r.error) { alerta.textContent = mensagemRegisto(r.error); verificar(el, r.error); return; }
        if (r.data?.session) { resolver(r.data.session); return; }
        mostrarEnviado();
        return;
      }

      // Recuperar: a resposta é sempre a mesma (não diz se a conta existe). Só a rede e o limite avisam.
      const r = await pedir(botao, () => auth.resetPasswordForEmail(email, { redirectTo: enderecoDaApp() }).catch((e) => ({ error: e })));
      verificar(el, r.error);
      if (r.error && (erroDeRedeAuth(r.error) || limite(r.error))) {
        alerta.textContent = erroDeRedeAuth(r.error) ? SEM_LIGACAO : DEMASIADOS;
        return;
      }
      estadoOk.textContent = 'Se existir uma conta com esse e-mail, vai receber uma ligação.';
    }

    function mostrarEnviado() {
      const el = caixa(raiz, `
        <h1 tabindex="-1">Veja o seu e-mail</h1>
        <p class="explica" role="status"></p>
        <div class="secundarias"><button class="ligacao" type="button" data-modo="entrar">Voltar a Entrar</button></div>`);
      el.querySelector('.explica').textContent = `Enviámos um e-mail para ${email}. Abra a ligação para confirmar a conta e depois entre aqui. `
        + 'Se não chegar nenhum e-mail, talvez já tenha conta: entre ou recupere a palavra-passe.';
      el.querySelector('[data-modo]').addEventListener('click', () => abrirModo('entrar', { focar: 'titulo' }));
      el.querySelector('h1').focus({ preventScroll: true });
    }

    abrirModo('entrar', { aviso, erro });
  });
}

// Depois de uma ligação de recuperação (já com sessão). Resolve quando a palavra-passe muda;
// rejeita com 'sair' se a pessoa escolher Terminar sessão.
export function mostrarNovaSenha(raiz, auth, { email = '' } = {}) {
  return new Promise((resolver, rejeitar) => {
    const el = caixa(raiz, `
      <h1 tabindex="-1">Nova palavra-passe</h1>
      <p class="explica">Escolha uma ${PP} nova para <b>${esc(email)}</b>.</p>
      <form novalidate>
        <p class="alerta" role="alert"></p>
        <input class="so-gestor" type="email" name="username" autocomplete="username" value="${esc(email)}" readonly tabindex="-1" aria-hidden="true">
        ${camposSenhaNova('repor', 'Nova palavra-passe')}
        <button class="botao" type="submit">Guardar palavra-passe</button>
      </form>
      <div class="secundarias"><button class="ligacao" type="button" data-sair>Terminar sessão</button></div>`);
    const form = el.querySelector('form');
    const alerta = el.querySelector('[role="alert"]');
    const botao = form.querySelector('button[type="submit"]');
    ligarOlho(form);
    let aGuardar = false;
    el.querySelector('[data-sair]').addEventListener('click', () => { if (!aGuardar) rejeitar(new Error('sair')); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (aGuardar) return;
      const v = validarSenhaNova(form.querySelector('#repor-nova'), form.querySelector('#repor-confirmar'));
      if (v.erro) { alerta.textContent = v.erro; v.campo.focus(); return; }
      aGuardar = true;
      alerta.textContent = '';
      ocupado(botao, true);
      const { error } = await auth.updateUser({ password: v.senha }).catch((erro) => ({ error: erro }));
      if (!error) { resolver(); return; }
      alerta.textContent = mensagemNovaSenha(error);
      ocupado(botao, false);
      aGuardar = false;
      form.querySelector('#repor-nova').select();
    });
    form.querySelector('#repor-nova').focus({ preventScroll: true });
  });
}

// Ligação com token_hash: só se usa depois de a pessoa carregar em Continuar (os verificadores de
// ligações dos e-mails de empresa abrem a página mas não carregam no botão). Resolve true ou false.
export function mostrarContinuarLigacao(raiz, { tipo = '' } = {}) {
  return new Promise((resolver) => {
    const titulo = tipo === 'recovery' ? `Mudar a ${PP}` : ['email', 'signup'].includes(tipo) ? 'Confirmar a conta' : 'Ligação do e-mail';
    const el = caixa(raiz, `
      <h1 tabindex="-1">${titulo}</h1>
      <p class="explica">Carregue em Continuar para usar a ligação que recebeu por e-mail.</p>
      <button class="botao" type="button" data-continuar>Continuar</button>
      <div class="secundarias"><button class="ligacao" type="button" data-agora-nao>Agora não</button></div>`);
    const continuar = el.querySelector('[data-continuar]');
    continuar.addEventListener('click', () => { ocupado(continuar, true); resolver(true); });
    el.querySelector('[data-agora-nao]').addEventListener('click', () => resolver(false));
    el.querySelector('h1').focus({ preventScroll: true });
  });
}

const alteracoes = (n) => (n === 1 ? '1 alteração' : `${n} alterações`);

// A ligação é de outra conta e há uma sessão aberta ou alterações por enviar de outra pessoa.
// Nada muda até a pessoa escolher. enviar(): tenta enviar a fila e devolve quantas ficaram (null se
// não se pode enviar, por falta da sessão da conta dona). Resolve 'mudar' ou 'cancelar'.
export function mostrarOutraConta(raiz, { emailNovo = '', emailAtual = '', pendentes = 0, enviar = null } = {}) {
  return new Promise((resolver) => {
    const el = caixa(raiz, `
      <h1 tabindex="-1">Esta ligação é de outra conta</h1>
      <p class="explica">A ligação é da conta <b>${esc(emailNovo)}</b>.
        ${emailAtual ? `Neste aparelho está aberta a sessão de <b>${esc(emailAtual)}</b>.` : 'Neste aparelho há dados de outra conta.'}</p>
      ${pendentes ? `<p class="aviso-pendentes">Há ${alteracoes(pendentes)} por enviar da conta atual.</p>` : ''}
      <p class="alerta" role="alert"></p>
      <button class="botao" type="button" data-principal></button>
      <button class="botao-sec perigo" type="button" data-perder hidden>Mudar e perder as alterações</button>
      <div class="secundarias"><button class="ligacao" type="button" data-cancelar>Cancelar</button></div>`);
    const principal = el.querySelector('[data-principal]');
    const perder = el.querySelector('[data-perder]');
    const alerta = el.querySelector('[role="alert"]');
    const cancelar = el.querySelector('[data-cancelar]');
    // Sem alterações por enviar, mudar não perde nada. Com elas, envia-se primeiro; se não der para
    // enviar, mudar só com o botão que diz que se perdem.
    const modo = !pendentes ? 'mudar' : enviar ? 'enviar' : 'perder';
    principal.textContent = { mudar: 'Mudar de conta', enviar: 'Enviar e mudar de conta', perder: 'Mudar e perder as alterações' }[modo];
    if (modo === 'perder') principal.className = 'botao-sec perigo';
    principal.addEventListener('click', async () => {
      if (modo !== 'enviar') { resolver('mudar'); return; }
      alerta.textContent = '';
      ocupado(principal, true);
      cancelar.disabled = true;
      const ficaram = await enviar().catch(() => pendentes);
      ocupado(principal, false);
      cancelar.disabled = false;
      if (!ficaram) { resolver('mudar'); return; }
      alerta.textContent = `Não foi possível enviar ${alteracoes(ficaram)}. Se mudar de conta agora, ${ficaram === 1 ? 'perde-se' : 'perdem-se'}.`;
      perder.hidden = false;
      principal.textContent = 'Tentar enviar outra vez';
      principal.setAttribute('aria-label', 'Tentar enviar outra vez');
      cancelar.focus();
    });
    perder.addEventListener('click', () => resolver('mudar'));
    cancelar.addEventListener('click', () => resolver('cancelar'));
    cancelar.focus({ preventScroll: true });
  });
}

// Entrou outra conta e a anterior tem alterações que ainda não chegaram ao servidor.
// Resolve true (entrar mesmo assim: perdem-se) ou false (cancelar).
export function mostrarPerderAlteracoes(raiz, { pendentes = 1 } = {}) {
  return new Promise((resolver) => {
    const um = pendentes === 1;
    const el = caixa(raiz, `
      <h1 tabindex="-1">Alterações por enviar</h1>
      <p class="explica"></p>
      <button class="botao" type="button" data-cancelar>Cancelar</button>
      <button class="botao-sec perigo" type="button" data-entrar>Entrar mesmo assim</button>`);
    el.querySelector('.explica').textContent = `Há ${alteracoes(pendentes)} por enviar da conta anterior que ainda não ${um ? 'chegou' : 'chegaram'} ao servidor. `
      + `Se entrar com outra conta, ${um ? 'perde-se' : 'perdem-se'}.`;
    el.querySelector('[data-cancelar]').addEventListener('click', () => resolver(false));
    el.querySelector('[data-entrar]').addEventListener('click', () => resolver(true));
    el.querySelector('h1').focus({ preventScroll: true });
  });
}
