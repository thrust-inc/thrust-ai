// Os modelos de atendimento que o painel lê: a fila de quem espera horário e o resumo da visita
// para o corretor saem da definição. A pasta é a do repositório, packages/domain/modelos, que o
// build leva junto (outputFileTracingIncludes). PASTA_MODELOS troca a pasta, para os testes.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lerModelosDeAtendimento, type ModelosDeAtendimento } from '@thrust/domain';

// Lidos uma vez por processo. Em dev, o hot reload recria módulos: o globalThis guarda a leitura.
const global = globalThis as unknown as { __thrustModelos?: ModelosDeAtendimento };

export function modelos(): ModelosDeAtendimento {
  if (!global.__thrustModelos) {
    // O servidor do Next roda na pasta do app, em dev e no build standalone.
    const pasta = process.env.PASTA_MODELOS ?? join(process.cwd(), '..', '..', 'packages', 'domain', 'modelos');
    // Pasta ausente não é "sem modelos": é o build sem os arquivos, e a aba Visitas ficaria muda.
    // O comentário evita que o empacotador rastreie o projeto inteiro por causa do caminho montado.
    if (!existsSync(/*turbopackIgnore: true*/ pasta))
      throw new Error(`pasta dos modelos de atendimento não encontrada: ${pasta}`);
    global.__thrustModelos = lerModelosDeAtendimento(pathToFileURL(`${pasta}/`));
  }
  return global.__thrustModelos;
}
