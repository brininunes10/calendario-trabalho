import 'fake-indexeddb/auto';
import { test, expect, vi } from 'vitest';
import { abrir, caminhoAnexo } from '../src/dados/local.js';
import { criarSync, ctxDe } from '../src/dados/sync.js';
import { criarDemo } from '../src/dados/demo.js';
import { criarRemoto } from '../src/dados/remoto.js';
import { totaisMes, totaisAno } from '../src/logica/totais.js';
import { ctx as sintetico } from './fixtures/calendario-sintetico.js';

let n = 0;
const nova = () => abrir(`teste-${++n}`);

// Remoto falso: regista as chamadas e pode estar "sem rede".
function remotoFalso() {
  const r = {
    semRede: false,
    chamadas: [],
    async puxar() {
      if (r.semRede) throw new Error('sem rede');
      return { tabelas: {} };
    },
    async enviar(op) {
      if (r.semRede) throw new Error('sem rede');
      r.chamadas.push(['enviar', op.tabela, op]);
    },
    async enviarFicheiro(caminho, blob) {
      if (r.semRede) throw new Error('sem rede');
      r.chamadas.push(['ficheiro', caminho, await blob.text()]);
    },
    async urlTemporario(caminho) { return `url:${caminho}`; },
  };
  return r;
}

// Liga ou desliga a rede de um remoto verdadeiro (o da demonstração).
function comRede(remoto) {
  const r = { ...remoto, semRede: false };
  for (const k of ['puxar', 'enviar', 'enviarFicheiro']) {
    r[k] = (...a) => (r.semRede ? Promise.reject(new Error('sem rede')) : remoto[k](...a));
  }
  return r;
}

// A hora da alteração vem da op (criada_no_aparelho); a da linha só conta quando vai direto ao servidor.
const dia = (data, tipo, atualizado_em) => ({ tabela: 'dias', tipo: 'upsert', linha: { data, tipo, atualizado_em }, criada_no_aparelho: atualizado_em });
const apagarDia = (data, criada_no_aparelho) => ({ tabela: 'dias', tipo: 'delete', linha: { data }, criada_no_aparelho });
const anexo = (id) => ({ tabela: 'anexos', tipo: 'insert', linha: { id, nota_id: 'n1', versao_id: 'v1', caminho: `u/${id}-x.svg`, nome: 'x.svg', tipo_mime: 'image/svg+xml', tamanho: 6 } });

test('aplicar grava logo e fica pendente', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  await sync.aplicar(dia('2026-11-05', 'ferias', '2026-11-05T10:00:00.000Z'));
  expect(await local.ler('dias')).toEqual([{ data: '2026-11-05', tipo: 'ferias', atualizado_em: '2026-11-05T10:00:00.000Z', apagado: false }]);
  expect(sync.pendentes()).toBe(1);
  expect(remoto.chamadas).toEqual([]);
  // Uma nova instância (app reaberta) vê a mesma fila.
  const outra = criarSync(local, remoto);
  await outra.pronto;
  expect(outra.pendentes()).toBe(1);
});

test('aplicarVarias grava todas pela ordem e avisa uma vez', async () => {
  const local = await nova();
  const sync = criarSync(local, remotoFalso());
  await sync.pronto;
  let avisos = 0;
  sync.aoMudar(() => avisos++);
  await sync.aplicarVarias([dia('2026-11-02', 'ferias', '2026-11-01T10:00:00.000Z'), dia('2026-11-03', 'ferias', '2026-11-01T10:00:01.000Z')]);
  expect((await local.ler('dias')).map((d) => d.data)).toEqual(['2026-11-02', '2026-11-03']);
  expect(sync.pendentes()).toBe(2);
  expect(avisos).toBe(1);
  // Uma op inválida recusa o conjunto antes de gravar.
  await expect(sync.aplicarVarias([dia('2026-11-04', 'ferias'), { tabela: 'notas', tipo: 'upsert', linha: {} }])).rejects.toThrow();
  expect(await local.ler('dias')).toHaveLength(2);
});

test('sincronizar envia por ordem e esvazia', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  const avisos = vi.fn();
  sync.aoMudar(avisos);
  await sync.aplicar({ tabela: 'notas', tipo: 'insert', linha: { id: 'n1' } });
  await sync.aplicar({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: 'v1', nota_id: 'n1', data: '2026-11-05', tipo: 'outro', texto: 'a' } });
  await sync.aplicar(dia('2026-11-06', 'falta', '2026-11-06T10:00:00.000Z'));
  expect(sync.pendentes()).toBe(3);
  expect(await sync.sincronizar()).toMatchObject({ enviadas: 3, falhadas: 0 });
  expect(remoto.chamadas.map((c) => c[1])).toEqual(['notas', 'nota_versoes', 'dias']);
  expect(sync.pendentes()).toBe(0);
  expect(await local.fila()).toEqual([]);
  expect(avisos).toHaveBeenCalled();
});

test('sem rede: mantém a fila e não perde nada', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  remoto.semRede = true;
  await sync.aplicar({ tabela: 'notas', tipo: 'insert', linha: { id: 'n1' } });
  await sync.aplicar({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: 'v1', nota_id: 'n1', data: '2026-11-05', tipo: 'outro', texto: 'escrito offline' } });
  expect(await sync.sincronizar()).toMatchObject({ enviadas: 0, falhadas: 2 });
  expect(sync.pendentes()).toBe(2);
  expect((await local.ler('nota_versoes'))[0].texto).toBe('escrito offline');
  // Falha a meio: o que já foi fica enviado, o resto espera, pela mesma ordem.
  remoto.semRede = false;
  const enviar = remoto.enviar;
  remoto.enviar = async (op) => { if (op.tabela === 'nota_versoes') throw new Error('falhou'); return enviar(op); };
  expect(await sync.sincronizar()).toMatchObject({ enviadas: 1, falhadas: 1 });
  expect((await local.fila()).map((o) => o.tabela)).toEqual(['nota_versoes']);
  remoto.enviar = enviar;
  expect(await sync.sincronizar()).toMatchObject({ enviadas: 1, falhadas: 0 });
  expect(sync.pendentes()).toBe(0);
});

test('anexo offline enviado depois', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  remoto.semRede = true;
  await sync.aplicar({ ...anexo('a1'), ficheiro: new Blob(['<svg/>'], { type: 'image/svg+xml' }) });
  await sync.sincronizar();
  expect(sync.pendentes()).toBe(1);
  remoto.semRede = false;
  await sync.sincronizar();
  expect(remoto.chamadas.map((c) => c.slice(0, 2))).toEqual([['ficheiro', 'u/a1-x.svg'], ['enviar', 'anexos']]);
  expect(remoto.chamadas[0][2]).toBe('<svg/>');
  expect(await (await local.lerFicheiro('a1')).text()).toBe('<svg/>');
});

test('conflito em dias: ganha atualizado_em mais recente', async () => {
  const servidor = criarDemo({ vazio: true });
  const remoto = comRede(servidor);
  const local = await nova();
  const sync = criarSync(local, remoto);
  // Aparelho A grava às 10h; o aparelho B (direto no servidor) grava às 11h.
  await sync.aplicar(dia('2026-11-05', 'trabalho', '2026-11-05T10:00:00.000Z'));
  await servidor.enviar(dia('2026-11-05', 'ferias', '2026-11-05T11:00:00.000Z'));
  await sync.sincronizar();
  expect((await local.ler('dias')).find((d) => d.data === '2026-11-05').tipo).toBe('ferias');
  // Agora A grava mais tarde (12h, offline) e ganha quando volta a rede.
  remoto.semRede = true;
  await sync.aplicar(dia('2026-11-05', 'falta', '2026-11-05T12:00:00.000Z'));
  await sync.sincronizar();
  remoto.semRede = false;
  await sync.sincronizar();
  const noServidor = (await servidor.puxar()).tabelas.dias.find((d) => d.data === '2026-11-05');
  expect(noServidor.tipo).toBe('falta');
  expect((await local.ler('dias')).find((d) => d.data === '2026-11-05').tipo).toBe('falta');
  // Hora em formatos diferentes (servidor devolve +00:00) compara-se como hora, não como texto.
  await servidor.enviar(dia('2026-11-05', 'ferias', '2026-11-05T11:30:00+00:00'));
  await sync.sincronizar();
  expect((await local.ler('dias')).find((d) => d.data === '2026-11-05').tipo).toBe('falta');
});

test('mantém criada_no_aparelho na op', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  await sync.aplicar({ tabela: 'notas', tipo: 'insert', linha: { id: 'n1' }, criada_no_aparelho: '2026-11-05T09:00:00.000Z' });
  await sync.aplicar({ tabela: 'notas', tipo: 'insert', linha: { id: 'n2' } });
  await sync.sincronizar();
  const [op1, op2] = remoto.chamadas.map((c) => c[2]);
  expect(op1.criada_no_aparelho).toBe('2026-11-05T09:00:00.000Z');
  expect(op1.linha.criada_no_aparelho).toBe('2026-11-05T09:00:00.000Z');
  expect(op2.criada_no_aparelho).toMatch(/^\d{4}-\d\d-\d\dT/);
  expect(op2.linha.criada_no_aparelho).toBe(op2.criada_no_aparelho);
  expect(op1.id_local).not.toBe(op2.id_local);
  expect((await local.ler('notas')).find((x) => x.id === 'n1').criada_no_aparelho).toBe('2026-11-05T09:00:00.000Z');
});

test('notas, versões e anexos não se alteram nem apagam', async () => {
  const sync = criarSync(await nova(), remotoFalso());
  await expect(sync.aplicar({ tabela: 'notas', tipo: 'delete', linha: { id: 'n1' } })).rejects.toThrow();
  await expect(sync.aplicar({ tabela: 'nota_versoes', tipo: 'upsert', linha: { id: 'v1' } })).rejects.toThrow();
  await expect(sync.aplicar({ tabela: 'dias', tipo: 'insert', linha: { data: '2026-11-05', tipo: 'falta' } })).rejects.toThrow();
  expect(sync.pendentes()).toBe(0);
});

test('apagar um dia marca-o e versão do servidor substitui a local', async () => {
  const servidor = criarDemo({ vazio: true });
  const local = await nova();
  const sync = criarSync(local, servidor);
  await sync.aplicar(dia('2026-11-05', 'ferias', '2026-11-05T10:00:00.000Z'));
  await sync.aplicar({ tabela: 'notas', tipo: 'insert', linha: { id: 'n1' } });
  await sync.aplicar({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: 'v1', nota_id: 'n1', data: '2026-11-05', tipo: 'outro', texto: 'a' } });
  await sync.sincronizar();
  expect((await local.ler('nota_versoes'))[0].versao).toBe(1);
  await sync.aplicar({ tabela: 'dias', tipo: 'delete', linha: { data: '2026-11-05' }, criada_no_aparelho: '2026-11-05T13:00:00.000Z' });
  expect(await local.ler('dias')).toEqual([]);
  // Vai como upsert com apagado = true e a hora do apagar.
  const [op] = await local.fila();
  expect(op).toMatchObject({ tipo: 'upsert', linha: { data: '2026-11-05', tipo: 'ferias', apagado: true, atualizado_em: '2026-11-05T13:00:00.000Z' } });
  await sync.sincronizar();
  expect((await servidor.puxar()).tabelas.dias).toMatchObject([{ data: '2026-11-05', apagado: true }]);
  expect(await local.ler('dias')).toEqual([]);
  expect(await ctxDe(local).then((c) => c.marcacoes.size)).toBe(0);
  // Marcar outra vez o mesmo dia tira a marca de apagado.
  await sync.aplicar(dia('2026-11-05', 'falta', '2026-11-05T14:00:00.000Z'));
  await sync.sincronizar();
  expect((await servidor.puxar()).tabelas.dias).toMatchObject([{ tipo: 'falta', apagado: false }]);
  expect((await local.ler('dias'))[0].tipo).toBe('falta');
  // Apagar o que não existe no aparelho é um erro.
  await expect(sync.aplicar({ tabela: 'dias', tipo: 'delete', linha: { data: '2026-01-01' } })).rejects.toThrow(/nada para apagar/);
});

test('o concelho do ano vai e volta: aparelho, servidor e outro aparelho', async () => {
  const servidor = comRede(criarDemo());
  const a = criarSync(await nova(), servidor);
  await a.sincronizar();
  const linha = { ano: 2027, inicio: '2027-01-01', dias_ferias: 22, ferias_transitadas: 0, valor_diario_cent: 600, carnaval: true, concelho: 'lisboa' };
  await a.aplicar({ tabela: 'anos', tipo: 'upsert', linha });
  await a.sincronizar();
  expect((await servidor.puxar()).tabelas.anos.find((x) => x.ano === 2027).concelho).toBe('lisboa');
  const outro = await nova();
  await criarSync(outro, servidor).sincronizar();
  const ctx = await ctxDe(outro);
  expect(ctx.anos.get(2027).concelho).toBe('lisboa');
  expect(ctx.anos.get(2026).concelho).toBe('porto');
  // Sem concelho (null) também se guarda.
  await a.aplicar({ tabela: 'anos', tipo: 'upsert', linha: { ...linha, concelho: null } });
  await a.sincronizar();
  expect((await servidor.puxar()).tabelas.anos.find((x) => x.ano === 2027).concelho).toBeNull();
});

test('demo + ctxDe dá o calendário sintético', async () => {
  const local = await nova();
  const sync = criarSync(local, criarDemo());
  await sync.sincronizar();
  const ctx = await ctxDe(local);
  expect(ctx.anos.get(2026)).toMatchObject({ inicio: '2026-03-02', dias_ferias: 20, valor_diario_cent: 600, carnaval: true, concelho: 'porto' });
  expect(ctx.recibos.get('2026-03')).toEqual({ dias_pagos: 22, valor_cent: 13200 });
  for (let m = 1; m <= 12; m++) expect(totaisMes(2026, m, ctx, '2026-11-27')).toEqual(totaisMes(2026, m, sintetico, '2026-11-27'));
  expect(totaisAno(2026, ctx, '2026-11-27')).toEqual(totaisAno(2026, sintetico, '2026-11-27'));
  expect(await local.ler('notas')).toHaveLength(6);
  const [anexo] = await local.ler('anexos');
  expect(anexo.tipo_mime).toBe('image/svg+xml');
  expect(await criarDemo().urlTemporario(anexo.caminho)).toMatch(/^data:image\/svg\+xml/);
});

// Cliente Supabase falso, só para ver o que o remoto pede.
function clienteFalso({ existente = null, erroUpload = null } = {}) {
  const log = [];
  const consulta = (tabela) => {
    const q = {
      _linhas: [],
      select: (...a) => (log.push([tabela, 'select', ...a]), q),
      gt: (...a) => (log.push([tabela, 'gt', ...a]), q),
      eq: (...a) => (log.push([tabela, 'eq', ...a]), q),
      match: (...a) => (log.push([tabela, 'match', ...a]), q),
      order: () => q,
      range: () => q,
      maybeSingle: () => Promise.resolve({ data: existente, error: null }),
      upsert: (...a) => (log.push([tabela, 'upsert', ...a]), q),
      delete: () => (log.push([tabela, 'delete']), q),
      then: (ok, ko) => Promise.resolve({ data: [], error: null }).then(ok, ko),
    };
    return q;
  };
  const cliente = {
    from: consulta,
    storage: {
      from: () => ({
        upload: (...a) => (log.push(['storage', 'upload', ...a]), Promise.resolve({ data: null, error: erroUpload })),
        createSignedUrl: (c, s) => Promise.resolve({ data: { signedUrl: `assinado:${c}:${s}` }, error: null }),
      }),
    },
  };
  return { log, createClient: (...a) => (log.push(['createClient', ...a]), cliente) };
}

test('remoto: inserções só de acrescentar, sem substituir ficheiros', async () => {
  const f = clienteFalso();
  const r = await criarRemoto({ url: 'https://x.supabase.co', chave: 'k', createClient: f.createClient });
  // As ligações dos e-mails (tokens no #) trata-as a app, não o supabase-js (ver app.js).
  expect(f.log[0][3]).toEqual({ auth: { persistSession: true, storageKey: 'ponto-sessao', detectSessionInUrl: false, flowType: 'implicit' } });
  await r.enviar({ tabela: 'nota_versoes', tipo: 'insert', linha: { id: 'v1', nota_id: 'n1', versao: null, criada_em: 'x', texto: 'a' } });
  expect(f.log.at(-1)).toEqual(['nota_versoes', 'upsert', { id: 'v1', nota_id: 'n1', texto: 'a' }, { onConflict: 'id', ignoreDuplicates: true }]);
  await r.enviarFicheiro('u/a1-x.svg', new Blob(['<svg/>'], { type: 'image/svg+xml' }));
  expect(f.log.at(-1)[4]).toMatchObject({ upsert: false, contentType: 'image/svg+xml' });
  await expect(r.enviar({ tabela: 'notas', tipo: 'delete', linha: { id: 'n1' } })).rejects.toThrow();
  // Não há DELETE em lado nenhum: apagar é um upsert com apagado = true.
  await expect(r.enviar({ tabela: 'dias', tipo: 'delete', linha: { data: '2026-11-05' } })).rejects.toThrow();
  expect(f.log.some((l) => l[1] === 'delete')).toBe(false);
  await r.enviar({ tabela: 'recibos', tipo: 'upsert', linha: { ano: 2026, mes: 3, dias_pagos: 1, atualizado_em: '2026-11-05T12:00:00.000Z' } });
  expect(f.log.at(-1)[3]).toEqual({ onConflict: 'user_id,ano,mes' });
  await r.enviar({ tabela: 'licencas', tipo: 'upsert', linha: { id: 'l1', inicio: '2026-05-04', fim: '2026-05-05', atualizado_em: '2026-11-05T12:00:00.000Z' } });
  expect(f.log.at(-1)[3]).toEqual({ onConflict: 'id' });
  expect(await r.urlTemporario('u/a1-x.svg')).toMatch(/^assinado:u\/a1-x\.svg:/);
});

test('remoto: ficheiro já enviado conta como enviado; outro erro falha', async () => {
  const dup = clienteFalso({ erroUpload: { statusCode: '409', message: 'The resource already exists' } });
  const r1 = await criarRemoto({ url: 'u', chave: 'k', createClient: dup.createClient });
  await expect(r1.enviarFicheiro('u/a', new Blob(['x']))).resolves.toBeUndefined();
  const mau = clienteFalso({ erroUpload: { statusCode: '403', message: 'not allowed' } });
  const r2 = await criarRemoto({ url: 'u', chave: 'k', createClient: mau.createClient });
  await expect(r2.enviarFicheiro('u/a', new Blob(['x']))).rejects.toBeTruthy();
});

test('remoto: dia mais antigo não substitui o do servidor', async () => {
  const f = clienteFalso({ existente: { atualizado_em: '2026-11-05T11:00:00+00:00' } });
  const r = await criarRemoto({ url: 'u', chave: 'k', createClient: f.createClient });
  await r.enviar(dia('2026-11-05', 'falta', '2026-11-05T10:00:00.000Z'));
  expect(f.log.some((l) => l[1] === 'upsert')).toBe(false);
  await r.enviar(dia('2026-11-05', 'falta', '2026-11-05T12:00:00.000Z'));
  expect(f.log.at(-1)).toEqual(['dias', 'upsert', { data: '2026-11-05', tipo: 'falta', atualizado_em: '2026-11-05T12:00:00.000Z' }, { onConflict: 'user_id,data' }]);
});

test('editar uma cópia da linha ({...linha}) leva a hora da edição e ganha', async () => {
  const servidor = criarDemo({ vazio: true });
  const remoto = comRede(servidor);
  const local = await nova();
  const sync = criarSync(local, remoto);
  remoto.semRede = true;
  await sync.aplicar(dia('2026-11-05', 'trabalho', '2026-11-05T10:00:00.000Z'));
  // Outro aparelho grava às 11h; aqui edita-se às 12h a partir da linha antiga (hora das 10h).
  await servidor.enviar(dia('2026-11-05', 'ferias', '2026-11-05T11:00:00.000Z'));
  const [antiga] = await local.ler('dias');
  await sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { ...antiga, tipo: 'falta' }, criada_no_aparelho: '2026-11-05T12:00:00.000Z' });
  expect((await local.ler('dias'))[0].atualizado_em).toBe('2026-11-05T12:00:00.000Z');
  remoto.semRede = false;
  await sync.sincronizar();
  expect((await local.ler('dias'))[0].tipo).toBe('falta');
  expect((await servidor.puxar()).tabelas.dias[0]).toMatchObject({ tipo: 'falta', atualizado_em: '2026-11-05T12:00:00.000Z' });
  // Sem hora na op, usa a de agora (nunca a da linha copiada).
  await sync.aplicar({ tabela: 'dias', tipo: 'upsert', linha: { ...antiga, tipo: 'ferias' } });
  expect(Date.parse((await local.ler('dias'))[0].atualizado_em)).toBeGreaterThan(Date.parse('2026-11-05T12:00:00.000Z'));
});

test('anexo: ficheiro, linha e fila gravados juntos', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  await sync.aplicar({ ...anexo('a2'), ficheiro: new Blob(['<svg/>'], { type: 'image/svg+xml' }) });
  expect(await (await local.lerFicheiro('a2')).text()).toBe('<svg/>');
  const [op] = await local.fila();
  expect(op.ficheiro).toBeUndefined();
  await sync.sincronizar();
  expect(remoto.chamadas.map((c) => c.slice(0, 2))).toEqual([['ficheiro', 'u/a2-x.svg'], ['enviar', 'anexos']]);
});

test('anexo sem ficheiro: recusado ao gravar e trava a fila ao enviar', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  await expect(sync.aplicar(anexo('a3'))).rejects.toThrow(/sem ficheiro/);
  expect(sync.pendentes()).toBe(0);
  // Se mesmo assim chegar à fila sem ficheiro, não se envia a linha nem se tira da fila.
  await porNaFilaDireto(local.nome, [
    { ...anexo('a3'), id_local: 'x1', criada_no_aparelho: '2026-11-05T10:00:00.000Z' },
    { ...dia('2026-11-06', 'falta', '2026-11-06T10:00:00.000Z'), id_local: 'x2' },
  ]);
  const r = await sync.sincronizar();
  expect(r).toMatchObject({ enviadas: 0, falhadas: 2 });
  expect(r.erro.message).toMatch(/sem ficheiro/);
  expect(remoto.chamadas).toEqual([]);
  expect((await local.fila()).map((o) => o.id_local)).toEqual(['x1', 'x2']);
});

// Escreve na loja "fila" sem passar pela app (simula uma fila estragada).
function porNaFilaDireto(nome, ops) {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(nome);
    r.onerror = () => ko(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('fila', 'readwrite');
      for (const op of ops) t.objectStore('fila').add(op);
      t.oncomplete = () => { r.result.close(); ok(); };
      t.onerror = () => ko(t.error);
    };
  });
}

test('"Repor" mais recente não é desfeito por uma edição mais antiga enviada depois', async () => {
  const servidor = criarDemo({ vazio: true });
  const iphone = comRede(servidor);
  const localI = await nova();
  const syncI = criarSync(localI, iphone);
  const localC = await nova();
  const syncC = criarSync(localC, servidor);
  await syncC.aplicar(dia('2026-11-05', 'trabalho', '2026-11-05T10:00:00.000Z'));
  await syncC.sincronizar();
  await syncI.sincronizar();
  // 11h: o iPhone, sem rede, muda para férias. 12h: o computador repõe o dia (apaga).
  iphone.semRede = true;
  await syncI.aplicar({ ...dia('2026-11-05', 'ferias'), criada_no_aparelho: '2026-11-05T11:00:00.000Z' });
  await syncC.aplicar({ tabela: 'dias', tipo: 'delete', linha: { data: '2026-11-05' }, criada_no_aparelho: '2026-11-05T12:00:00.000Z' });
  await syncC.sincronizar();
  // 13h: o iPhone envia. O apagar das 12h ganha nos dois aparelhos.
  iphone.semRede = false;
  await syncI.sincronizar();
  expect((await servidor.puxar()).tabelas.dias).toMatchObject([{ apagado: true, atualizado_em: '2026-11-05T12:00:00.000Z' }]);
  expect(await localI.ler('dias')).toEqual([]);
  await syncC.sincronizar();
  expect(await localC.ler('dias')).toEqual([]);
  // Apagar com hora anterior à do servidor não apaga: o dia volta ao aparelho.
  await syncI.aplicar(dia('2026-11-05', 'falta', '2026-11-05T15:00:00.000Z'));
  await syncI.sincronizar();
  await syncC.sincronizar();
  await syncC.aplicar({ tabela: 'dias', tipo: 'delete', linha: { data: '2026-11-05' }, criada_no_aparelho: '2026-11-05T14:00:00.000Z' });
  await syncC.sincronizar();
  expect((await localC.ler('dias'))[0].tipo).toBe('falta');
});

test('leitura completa: sai do aparelho o que o servidor não tem, exceto o que está na fila', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  // X está no aparelho, sem nada por enviar, e já não existe no servidor.
  await local.gravar('dias', [{ data: '2026-11-05', tipo: 'falta', atualizado_em: '2026-11-05T10:00:00.000Z', apagado: false }]);
  await local.gravar('notas', [{ id: 'n-local' }]);
  // Y é gravado enquanto se lê o servidor: fica na fila e não pode desaparecer.
  remoto.puxar = async () => {
    await sync.aplicar(dia('2026-11-06', 'ferias', '2026-11-06T10:00:00.000Z'));
    return { tabelas: { dias: [], notas: [] } };
  };
  await sync.sincronizar();
  expect((await local.ler('dias')).map((d) => d.data)).toEqual(['2026-11-06']);
  expect(sync.pendentes()).toBe(1);
  // Notas nunca saem do aparelho.
  expect(await local.ler('notas')).toHaveLength(1);
});

test('caminho do anexo sem o nome original', () => {
  expect(caminhoAnexo('u1', 'a1', 'Declaração de presença.PDF')).toBe('u1/a1.pdf');
  expect(caminhoAnexo('u1', 'a1', 'foto.JPÉG')).toBe('u1/a1.jpeg');
  expect(caminhoAnexo('u1', 'a1', 'sem extensão')).toBe('u1/a1.bin');
  expect(caminhoAnexo('u1', 'a1', '.oculto')).toBe('u1/a1.bin');
  expect(caminhoAnexo('u1', 'a1', 'ficha.çã')).toBe('u1/a1.ca');
  expect(caminhoAnexo('u1', 'a1', 'x.')).toBe('u1/a1.bin');
});

// Uma alteração feita a meio da leitura do servidor (entre ler o aparelho e gravar o que veio)
// não pode ser apagada nem substituída pela linha do servidor.
function localComAlteracaoAMeio(local, quando, fazer) {
  let feito = false;
  const aMeio = (original) => async (tabela, ...resto) => {
    const vigiar = tabela === 'dias' && !feito && (original !== local.ler || resto[0]?.comApagadas);
    if (!vigiar) return original(tabela, ...resto);
    feito = true;
    if (quando === 'antes') { await fazer(); return original(tabela, ...resto); }
    const r = original(tabela, ...resto);
    await fazer();
    return r;
  };
  return { ...local, ler: aMeio(local.ler), ...(local.trocar ? { trocar: aMeio(local.trocar) } : {}) };
}

test('alteração feita durante a leitura do servidor sobrevive (não é substituída)', async () => {
  const base = await nova();
  const remoto = remotoFalso();
  remoto.puxar = async () => ({ tabelas: { dias: [{ data: '2026-11-05', tipo: 'trabalho', atualizado_em: '2026-01-01T00:00:00.000Z', apagado: false }] } });
  let sync;
  const local = localComAlteracaoAMeio(base, 'depois', () => sync.aplicar(dia('2026-11-05', 'ferias', '2026-11-20T10:00:00.000Z')));
  sync = criarSync(local, remoto);
  await sync.pronto;
  await sync.sincronizar();
  expect((await base.ler('dias')).find((d) => d.data === '2026-11-05').tipo).toBe('ferias');
  expect(sync.pendentes()).toBe(1);
});

test('linha criada durante a leitura do servidor não é apagada', async () => {
  const base = await nova();
  const remoto = remotoFalso();
  remoto.puxar = async () => ({ tabelas: { dias: [] } });
  let sync;
  const local = localComAlteracaoAMeio(base, 'antes', () => sync.aplicar(dia('2026-11-06', 'ferias', '2026-11-20T10:00:00.000Z')));
  sync = criarSync(local, remoto);
  await sync.pronto;
  await sync.sincronizar();
  expect((await base.ler('dias')).map((d) => d.data)).toEqual(['2026-11-06']);
});

test('números fora do int do Postgres nunca entram na fila', async () => {
  const local = await nova();
  const sync = criarSync(local, remotoFalso());
  await sync.pronto;
  const pag = (valor_cent) => ({ tabela: 'pagamentos', tipo: 'upsert', linha: { id: 'p1', data: '2026-11-05', descricao: '', dias: 1, valor_cent, licenca_id: null } });
  await expect(sync.aplicar(pag(99999999999))).rejects.toThrow(/fora do intervalo/);
  await expect(sync.aplicar(pag(2 ** 31))).rejects.toThrow(/fora do intervalo/);
  await expect(sync.aplicar(pag(12.5))).rejects.toThrow(/fora do intervalo/);
  await expect(sync.aplicar(pag(Number.NaN))).rejects.toThrow(/fora do intervalo/);
  await expect(sync.aplicarVarias([dia('2026-11-04', 'ferias'), pag(2 ** 31)])).rejects.toThrow(/fora do intervalo/);
  expect(await local.fila()).toEqual([]);
  expect(await local.ler('dias')).toEqual([]);
  await sync.aplicar(pag(2 ** 31 - 1));
  expect(sync.pendentes()).toBe(1);
});

test('erro ao enviar diz qual foi a alteração; descartar tira-a da fila e da cópia local', async () => {
  const local = await nova();
  const remoto = remotoFalso();
  const sync = criarSync(local, remoto);
  await sync.aplicar(dia('2026-11-05', 'ferias', '2026-11-05T10:00:00.000Z'));
  await sync.aplicar(dia('2026-11-06', 'falta', '2026-11-06T10:00:00.000Z'));
  const enviar = remoto.enviar;
  remoto.enviar = async (op) => { if (op.linha.data === '2026-11-05') throw new Error('recusado'); return enviar(op); };
  const r = await sync.sincronizar();
  expect(r).toMatchObject({ enviadas: 0, falhadas: 2 });
  expect(r.op.linha.data).toBe('2026-11-05');
  await sync.descartar(r.op.id_local);
  expect(sync.pendentes()).toBe(1);
  expect((await local.ler('dias')).map((d) => d.data)).toEqual(['2026-11-06']);
  expect(await sync.sincronizar()).toMatchObject({ enviadas: 1, falhadas: 0 });
  // Uma op que já não está na fila: nada acontece.
  await sync.descartar('nao-existe');
  expect(sync.pendentes()).toBe(0);
});

test('descartar uma alteração deixa a linha local quando outra na fila é da mesma chave', async () => {
  const local = await nova();
  const sync = criarSync(local, remotoFalso());
  await sync.aplicar(dia('2026-11-05', 'ferias', '2026-11-05T10:00:00.000Z'));
  await sync.aplicar(dia('2026-11-05', 'falta', '2026-11-05T11:00:00.000Z'));
  const [primeira] = await local.fila();
  await sync.descartar(primeira.id_local);
  expect(sync.pendentes()).toBe(1);
  expect((await local.ler('dias'))[0].tipo).toBe('falta');
});

test('remoto: o cliente para verificar ligações de e-mail fica só em memória', async () => {
  const f = clienteFalso();
  const r = await criarRemoto({ url: 'https://x.supabase.co', chave: 'k', createClient: f.createClient });
  r.authTemporario();
  // Nunca grava nem lê a sessão guardada ('ponto-sessao') nem a renova sozinho.
  expect(f.log.at(-1)).toEqual(['createClient', 'https://x.supabase.co', 'k',
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' } }]);
});
