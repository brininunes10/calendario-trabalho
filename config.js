// Projeto Supabase por omissão: quem abre o endereço simples da app liga-se a este projeto,
// sem precisar da ligação #config=.
//
// ATENÇÃO: só a chave PUBLICÁVEL (sb_publishable_…) pode estar aqui, porque este ficheiro é público.
// Nunca ponha aqui a chave secreta nem a service_role.
//
// Uma configuração guardada no aparelho (ligação #config= ou «Mudar ligação») tem sempre prioridade.
// Com url ou chave vazias, a app volta a mostrar o ecrã «Ligar ao Supabase».
export const CONFIG_PADRAO = {
  url: 'https://tgduczwlkwriqymlyohe.supabase.co',
  chave: 'sb_publishable_xqoRRIbQ-VbPJjRGk_e8cg_N4QdFy_D',
  // E-mail para «Comentários e sugestões» em Definições › Sobre. Vazio: a ligação não aparece.
  contacto: 'suporte@mealheiroapp.pt',
  // Chave PÚBLICA das notificações (VAPID), para os lembretes. A privada só existe nos segredos da
  // Edge Function "lembretes" no Supabase. Vazio: Definições não mostra os lembretes.
  vapid: 'BDcqcSV98YmtuO9xWORgkizroT4PYrjS2O8szmWfCezOxoCkaiCX5vz1fvaDHi8q1FP3leKoEri1cwmm6j6yn9o',
};
