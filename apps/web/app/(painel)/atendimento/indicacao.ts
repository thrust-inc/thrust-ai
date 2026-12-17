import type { MotivoIndicacao } from '@thrust/domain';

/** Por que o lead ficou sem produto a indicar (A37). A equipe decide para onde levá-lo. */
export const ROTULO_MOTIVO_INDICACAO: Record<MotivoIndicacao, string> = {
  produto_nao_serve: 'Não se enquadra no produto',
  pediu_outro_produto: 'Pediu outras opções',
  sem_produto: 'Nenhum produto serviu',
};
