// Definições → Lembretes: notificações neste aparelho (Web Push). A inscrição fica na tabela
// "lembretes" do Supabase e a Edge Function "lembretes" manda-as às 19:00 (ver supabase/functions).
// No iPhone só funciona com a app instalada no ecrã principal (iOS 16.4 ou mais recente).

import { estado } from '../app.js';
import { CONFIG_PADRAO } from '../../config.js';

const ESPERA_MS = 8000;
const comPrazo = (p, ms = ESPERA_MS) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('demorou demasiado')), ms))]);
const chavePublica = () => String(CONFIG_PADRAO?.vapid ?? '').trim();

function paraBytes(base64url) {
  const b = atob(base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

const ehIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const suportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registo() {
  return comPrazo(navigator.serviceWorker.ready);
}

// Terminar sessão: este aparelho deixa de receber os lembretes desta conta (apaga a inscrição no
// servidor, se houver rede, e cancela-a no navegador). Nunca falha nem demora mais de uns segundos.
export async function desligarLembretes() {
  try {
    if (!suportado()) return;
    const reg = await comPrazo(navigator.serviceWorker.getRegistration(), 3000);
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await comPrazo(estado.remoto?.lembretes?.apagar(sub.endpoint) ?? Promise.resolve(), 3000).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  } catch { /* sem service worker ou sem rede: o servidor apaga a inscrição quando ela deixar de valer */ }
}

export const lembretesDisponiveis = () => Boolean(chavePublica()) && !estado.demo;

export function montarLembretes(caixa) {
  caixa.innerHTML = `<div class="def-cabeca"><h2 id="def-lemb-titulo">Lembretes</h2></div>
    <p class="def-explica">Notificações neste aparelho, às 19:00: o recibo por registar, as férias do ano anterior a acabar e as férias a começar.</p>
    <div class="def-lemb-corpo"></div>
    <p class="def-estado def-lemb-estado" role="status"></p>`;
  const corpo = caixa.querySelector('.def-lemb-corpo');
  const estadoTxt = caixa.querySelector('.def-lemb-estado');
  let inscricao = null; // PushSubscription
  let linha = null; // linha da tabela "lembretes"

  const ocupado = (sim) => { for (const b of corpo.querySelectorAll('button, input, select')) b.disabled = sim; };

  async function desenhar() {
    if (!suportado()) {
      corpo.innerHTML = `<p class="def-aviso">${ehIos()
        ? 'Para receber lembretes no iPhone, instale a app: no Safari, toque em Partilhar e depois em «Adicionar ao ecrã principal». Abra-a a partir do ícone e volte aqui.'
        : 'Este navegador não recebe notificações.'}</p>`;
      return;
    }
    if (Notification.permission === 'denied') {
      corpo.innerHTML = '<p class="def-aviso">As notificações estão bloqueadas para o Calendário. Autorize-as nas definições do aparelho (ou do navegador) e volte aqui.</p>';
      return;
    }
    try {
      inscricao = await (await registo()).pushManager.getSubscription();
      linha = inscricao ? await estado.remoto.lembretes.ler(inscricao.endpoint) : null;
    } catch (erro) {
      console.error(erro);
      corpo.innerHTML = '<p class="def-aviso">Não foi possível ver os lembretes deste aparelho. Confirme a rede e volte a abrir as Definições.</p>';
      return;
    }
    if (!inscricao || !linha) {
      corpo.innerHTML = '<button type="button" class="botao-sec ativar-lembretes">Ativar lembretes neste aparelho</button>';
      corpo.querySelector('.ativar-lembretes').addEventListener('click', ativar);
      return;
    }
    const dias = Array.from({ length: 28 }, (_, i) => i + 1);
    corpo.innerHTML = `<fieldset class="def-lemb-opcoes" aria-label="Que lembretes">
        <label class="caixa"><input type="checkbox" name="recibo"${linha.recibo ? ' checked' : ''}> Recibo por registar</label>
        <div class="campo def-lemb-dia"><label for="def-lemb-dia">Dia do mês para lembrar o recibo</label>
          <select id="def-lemb-dia" name="recibo_dia" aria-describedby="def-lemb-dia-ajuda">${dias.map((d) => `<option value="${d}"${d === linha.recibo_dia ? ' selected' : ''}>Dia ${d}</option>`).join('')}</select>
          <span class="ajuda" id="def-lemb-dia-ajuda">Se o recibo do mês anterior ainda não estiver registado; outra vez 5 dias depois.</span></div>
        <label class="caixa"><input type="checkbox" name="transitadas"${linha.transitadas ? ' checked' : ''}> Férias do ano anterior a acabar (1 e 20 de abril)</label>
        <label class="caixa"><input type="checkbox" name="ferias"${linha.ferias ? ' checked' : ''}> Férias a começar (na véspera)</label>
      </fieldset>
      <div class="def-lemb-botoes">
        <button type="button" class="botao-sec testar-lembretes">Enviar um teste</button>
        <button type="button" class="botao-sec desativar-lembretes">Desativar neste aparelho</button>
      </div>`;
    corpo.querySelector('.def-lemb-dia').hidden = !linha.recibo;
    corpo.querySelector('.def-lemb-opcoes').addEventListener('change', guardarOpcoes);
    corpo.querySelector('.testar-lembretes').addEventListener('click', testar);
    corpo.querySelector('.desativar-lembretes').addEventListener('click', desativar);
  }

  async function ativar() {
    estadoTxt.textContent = '';
    ocupado(true);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') {
        estadoTxt.textContent = 'Sem autorização para notificações, não há lembretes.';
        await desenhar();
        return;
      }
      const reg = await registo();
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chavePublica()) });
      const j = sub.toJSON();
      await estado.remoto.lembretes.guardar({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
      estadoTxt.textContent = 'Lembretes ativados neste aparelho.';
    } catch (erro) {
      console.error(erro);
      estadoTxt.textContent = 'Não foi possível ativar os lembretes. Confirme a rede e tente outra vez.';
    }
    await desenhar();
  }

  async function guardarOpcoes() {
    const f = corpo.querySelector('.def-lemb-opcoes');
    const novo = {
      endpoint: linha.endpoint, p256dh: linha.p256dh, auth: linha.auth,
      recibo: f.querySelector('[name="recibo"]').checked,
      recibo_dia: Number(f.querySelector('[name="recibo_dia"]').value),
      transitadas: f.querySelector('[name="transitadas"]').checked,
      ferias: f.querySelector('[name="ferias"]').checked,
    };
    corpo.querySelector('.def-lemb-dia').hidden = !novo.recibo;
    estadoTxt.textContent = '';
    try {
      await estado.remoto.lembretes.guardar(novo);
      linha = { ...linha, ...novo };
      estadoTxt.textContent = 'Guardado.';
    } catch (erro) {
      console.error(erro);
      estadoTxt.textContent = 'Não foi possível guardar. Confirme a rede e tente outra vez.';
      await desenhar();
    }
  }

  async function testar() {
    estadoTxt.textContent = '';
    ocupado(true);
    try {
      const r = await estado.remoto.lembretes.testar();
      estadoTxt.textContent = r?.enviadas ? 'Enviado. Deve chegar daqui a uns segundos.' : 'Não foi possível enviar: desative e volte a ativar os lembretes.';
    } catch (erro) {
      console.error(erro);
      estadoTxt.textContent = 'Não foi possível enviar o teste. Confirme a rede e tente outra vez.';
    }
    ocupado(false);
  }

  async function desativar() {
    estadoTxt.textContent = '';
    ocupado(true);
    try {
      await estado.remoto.lembretes.apagar(inscricao.endpoint);
      await inscricao.unsubscribe().catch(() => {});
      estadoTxt.textContent = 'Lembretes desativados neste aparelho.';
    } catch (erro) {
      console.error(erro);
      estadoTxt.textContent = 'Não foi possível desativar. Confirme a rede e tente outra vez.';
    }
    await desenhar();
  }

  desenhar();
}
