// Roda a recuperação das mídias de lead sem arquivo, com a configuração do próprio worker:
//   node src/scripts/recuperar-midias.ts            lista o que seria recuperado, sem gravar nada
//   node src/scripts/recuperar-midias.ts --aplicar  baixa na Meta, grava no Spaces e registra na mídia
import { criarDb, criarPool, gravarMidiaRecuperada, midiasSemArquivo, relogioDoSistema } from '@thrust/domain';
import { criarCanalRoteado, criarCanalSimulador, criarCanalWhatsapp } from '@thrust/channel';
import { criarArmazenamentoSpaces } from '@thrust/storage';
import { lerConfig } from '../config.ts';
import { recuperarMidias } from '../recuperar-midias.ts';

const argumentos = process.argv.slice(2);
const desconhecidos = argumentos.filter((a) => a !== '--aplicar');
if (desconhecidos.length > 0) {
  console.error(`argumento desconhecido: ${desconhecidos.join(' ')}. O único é --aplicar.`);
  process.exit(2);
}
const aplicar = argumentos.includes('--aplicar');

const config = lerConfig(process.env);
if (!config.whatsapp) throw new Error('sem a configuração da Meta, não há de onde baixar a mídia');
if (!config.spaces) throw new Error('sem a configuração do Spaces, não há onde gravar a mídia');

const db = criarDb(criarPool(config.url, 2, config.ca));
const canal = criarCanalRoteado({
  simulador: criarCanalSimulador(),
  whatsapp: criarCanalWhatsapp({ token: config.whatsapp.token }),
});
const armazenamento = criarArmazenamentoSpaces(config.spaces);

try {
  console.log(aplicar ? `gravando no bucket ${config.spaces.bucket}` : 'simulação: nada é baixado nem gravado');
  const r = await recuperarMidias(
    {
      listar: () => midiasSemArquivo(db),
      baixar: (alvo) => canal.baixarMidia(alvo),
      armazenamento,
      registrar: (p) => gravarMidiaRecuperada(db, p, relogioDoSistema),
      log: (linha) => console.log(linha),
    },
    { aplicar },
  );
  console.log(
    aplicar
      ? `${r.encontradas} sem arquivo: ${r.salvas} salvas, ${r.falhas} com falha, ${r.jaSalvas} já tinham arquivo`
      : `${r.encontradas} sem arquivo. Rode de novo com --aplicar para recuperar.`,
  );
  if (r.falhas > 0) process.exitCode = 1;
} finally {
  await db.fechar();
}
