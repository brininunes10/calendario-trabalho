// Criar e editar notas: a Tarefa 8 substitui este ficheiro. Por agora só avisa.

import { abrirFolha } from './folha.js';

export function abrirNota({ id = null } = {}) {
  const p = document.createElement('p');
  p.className = 'por-fazer';
  p.textContent = 'Criar e editar notas ainda não está disponível.';
  return abrirFolha(p, { titulo: id ? 'Nota' : 'Nova nota' });
}
