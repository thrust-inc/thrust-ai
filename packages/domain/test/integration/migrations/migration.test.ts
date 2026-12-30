import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, novoPool } from '../banco.ts';

test('a migration aplica do zero num banco vazio', async () => {
  await recriarBanco();
  const pool = novoPool(1);
  try {
    const tabelas = await pool.query(
      `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    assert.equal(tabelas.rows[0].n, 40);

    const parciais = await pool.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%WHERE%' ORDER BY indexname`,
    );
    assert.deepEqual(
      parciais.rows.map((r) => r.indexname),
      [
        'Convites_tenantId_email_pendente_key',
        'Mensagens_conversaId_enviando_key',
        'PerfisComprador_produtoId_padrao_key',
        'Roles_tenantId_administrador_key',
        'Turns_conversaId_pendente_key',
        'Turns_conversaId_rodando_key',
        'Visitas_leadId_produtoId_agendada_key',
      ],
    );

    // O catálogo não tem status de validação: item preenchido vale, item em branco não tem resposta.
    const status = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name IN ('status', 'statusUsos')
         AND table_name IN ('NotasProduto', 'PoliticasProduto', 'CategoriasUnidade')`,
    );
    assert.deepEqual(status.rows, []);
    const tipo = await pool.query(`SELECT 1 FROM pg_type WHERE typname = 'StatusValidacao'`);
    assert.equal(tipo.rowCount, 0);

    // A tipologia tem uma área só, uma categoria e a vaga, e o preço sai da categoria (A29, A30).
    const colunas = async (tabela: string) =>
      (
        await pool.query(
          `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
          [tabela],
        )
      ).rows.map((r) => r.column_name as string);
    const tipologias = await colunas('Tipologias');
    for (const c of ['areaM2', 'categoriaId', 'vagas']) assert.ok(tipologias.includes(c), c);
    for (const c of ['areaMinM2', 'areaMaxM2']) assert.ok(!tipologias.includes(c), c);
    assert.ok(!(await colunas('CategoriasUnidade')).includes('precoMin'));

    // Permuta não é política do catálogo.
    const politicas = await pool.query(`SELECT unnest(enum_range(NULL::"TipoPolitica"))::text AS v`);
    assert.deepEqual(
      politicas.rows.map((r) => r.v),
      ['locacao_temporada', 'composicao_renda', 'vagas', 'usos_permitidos'],
    );

    // Evals: tabelas globais, sem tenantId, com um resultado por caso, produto e repetição.
    const evals = await pool.query(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'tenantId' AND table_name IN ('ExecucoesEval', 'ResultadosEval')`,
    );
    assert.deepEqual(evals.rows, []);
    const unico = await pool.query(
      `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'ResultadosEval' AND indexdef LIKE 'CREATE UNIQUE%'
         AND indexname <> 'ResultadosEval_pkey'`,
    );
    assert.equal(unico.rowCount, 1);
    assert.match(unico.rows[0].indexdef, /\("execucaoId", suite, caso, produto, repeticao\)/);

    // Acesso (B2): a senha fica em Contas, e a sessão e o limite de tentativas ficam no banco.
    const users = await colunas('Users');
    assert.ok(!users.includes('senhaHash'));
    for (const c of ['emailVerificado', 'imagem']) assert.ok(users.includes(c), c);
    for (const c of ['token', 'userId', 'expiraEm', 'ip', 'userAgent']) {
      assert.ok((await colunas('Sessoes')).includes(c), c);
    }
    for (const c of ['userId', 'contaId', 'provedorId', 'senha']) assert.ok((await colunas('Contas')).includes(c), c);
    for (const c of ['identificador', 'valor', 'expiraEm']) assert.ok((await colunas('Verificacoes')).includes(c), c);
    for (const c of ['chave', 'contagem', 'ultimaRequisicao']) assert.ok((await colunas('LimitesTaxa')).includes(c), c);
    // Apagar o usuário apaga as sessões e as contas dele.
    const cascata = await pool.query(
      `SELECT conrelid::regclass::text AS tabela FROM pg_constraint
       WHERE contype = 'f' AND confdeltype = 'c' AND confrelid = '"Users"'::regclass ORDER BY 1`,
    );
    assert.deepEqual(
      cascata.rows.map((r) => r.tabela),
      ['"Contas"', '"Sessoes"'],
    );

    // Indicação entre produtos (A37): o campo do produto, com nenhum como padrão, a origem da
    // conversa e o aviso à equipe.
    const indicacao = await pool.query(
      `SELECT column_default, is_nullable FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'Produtos' AND column_name = 'indicacao'`,
    );
    assert.match(indicacao.rows[0].column_default, /^'nenhum'/);
    assert.equal(indicacao.rows[0].is_nullable, 'NO');
    const valores = await pool.query(`SELECT unnest(enum_range(NULL::"Indicacao"))::text AS v`);
    assert.deepEqual(
      valores.rows.map((r) => r.v),
      ['nenhum', 'mesma_incorporadora', 'todos'],
    );
    assert.ok((await colunas('Conversas')).includes('produtoOrigemId'));
    // DadosLead saiu com os modelos de atendimento: o que o lead conta fica em RespostasObjetivo.
    assert.deepEqual(await colunas('DadosLead'), []);
    // A qualificação ficou só com o status, a origem e quem qualificou à mão.
    assert.deepEqual((await colunas('Qualificacoes')).sort(), [
      'createdAt',
      'id',
      'leadId',
      'motivoDesqualificacao',
      'motivoManual',
      'origem',
      'produtoId',
      'qualificadoPor',
      'status',
      'updatedAt',
    ]);
    // O gancho saiu do anúncio e da persona: ia ao contexto da agente sem orientação de uso.
    assert.ok(!(await colunas('AnunciosMeta')).includes('gancho'));
    assert.ok(!(await colunas('PerfisComprador')).includes('ganchoPadrao'));
    // O rótulo do atendente saiu do produto e da persona: nenhum template usa mais a variável.
    for (const tabela of ['Produtos', 'PerfisComprador']) {
      assert.ok(!(await colunas(tabela)).includes('rotuloAtendente'), tabela);
    }
    // O portão de triagem saiu: nenhuma coluna nem enum dele fica no banco.
    for (const tabela of ['Conversas', 'Turns', 'Produtos', 'WaAccounts']) {
      assert.deepEqual(
        (await colunas(tabela)).filter((c) => /portao/i.test(c)),
        [],
        tabela,
      );
    }
    const enums = await pool.query(`SELECT typname FROM pg_type WHERE typname ILIKE '%portao%'`);
    assert.deepEqual(enums.rows, []);
    const avisos = await pool.query(`SELECT unnest(enum_range(NULL::"TipoNotificacao"))::text AS v`);
    assert.deepEqual(
      avisos.rows.map((r) => r.v),
      ['handoff', 'visita_nova', 'indicacao_pendente'],
    );

    const graphile = await pool.query(`SELECT 1 FROM pg_namespace WHERE nspname = 'graphile_worker'`);
    assert.equal(graphile.rowCount, 1);
  } finally {
    await pool.end();
  }
});
