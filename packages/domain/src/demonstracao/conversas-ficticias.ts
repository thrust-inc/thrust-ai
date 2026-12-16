// Conversas fictícias para testar o painel no preview: a Triagem em todos os estados e em mais de uma
// página, Conversas com a equipe, real, fora da janela e encerrada, visitas em todos os status,
// qualificados e indicações. Nada aqui vale para a produção.
//
// Tudo fica no número do simulador: o canal roteado entrega ao simulador o que sair delas, e nada
// chega à Meta. Os telefones têm DDD 00, que não existe. E nada fica para o agendador fazer: os nudges
// da janela aberta já estão gastos, as visitas passadas têm os envios marcados, e as agendadas ficam a
// mais de quatro dias. Quando alguém escreve pelo simulador num desses telefones, a conversa volta a
// andar como qualquer outra.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import type { CargaProduto } from '../catalogo/index.ts';
import { importarProduto } from '../catalogo/index.ts';
import { NUDGES_POR_JANELA } from '../agendador/index.ts';
import { TENTATIVAS_DO_PORTAO } from '../portao/index.ts';
import type {
  DirecaoMensagem,
  EtapaPortao,
  MotivoParada,
  NivelIntencao,
  OrigemMensagem,
  StatusConversa,
  StatusVisita,
} from '../generated/prisma/enums.ts';

/** DDI 55 e DDD 00: nenhum telefone fictício é de alguém. */
export const PREFIXO_TELEFONE_FICTICIO = '550099';
const PHONE_NUMBER_ID_SIMULADOR = 'simulador';

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

const NOMES = [
  'Ana Beatriz Souza',
  'Bruno Carvalho',
  'Camila Rocha',
  'Diego Martins',
  'Eduarda Lima',
  'Felipe Araújo',
  'Gabriela Nunes',
  'Henrique Barros',
  'Isabela Freitas',
  'João Pedro Alves',
  'Karina Teixeira',
  'Lucas Moreira',
  'Mariana Castro',
  'Nicolas Pereira',
  'Olívia Ramos',
  'Paulo Henrique Dias',
  'Rafaela Gomes',
  'Samuel Ribeiro',
  'Tatiane Melo',
  'Vinícius Cardoso',
  'Yasmin Correia',
  'André Fonseca',
  'Bianca Vieira',
  'Caio Mendes',
  'Débora Pinto',
  'Emerson Batista',
  'Fernanda Lopes',
  'Gustavo Rezende',
  'Helena Duarte',
  'Igor Campos',
  'Juliana Prado',
  'Leonardo Siqueira',
  'Luana Farias',
  'Marcelo Antunes',
  'Natália Brito',
  'Otávio Peixoto',
  'Priscila Macedo',
  'Renato Cunha',
  'Sabrina Queiroz',
  'Thiago Moura',
  'Vanessa Coelho',
  'Wagner Toledo',
  'Aline Santana',
  'Beatriz Viana',
  'Cristiano Paiva',
  'Daniela Bastos',
  'Elaine Guimarães',
  'Fábio Monteiro',
  'Giovana Sales',
  'Hugo Medeiros',
  'Ingrid Tavares',
  'Jefferson Lacerda',
  'Larissa Pacheco',
  'Mateus Aguiar',
  'Nathalia Borges',
  'Pedro Lucas Nogueira',
  'Renata Xavier',
  'Sérgio Leal',
  'Tainá Figueiredo',
  'Vitor Hugo Reis',
  'Alessandra Brandão',
  'Bernardo Matos',
  'Clara Esteves',
  'Davi Rangel',
  'Elisa Marinho',
  'Francisco Assis',
  'Gisele Amaral',
  'Heitor Bezerra',
  'Jéssica Lacerda',
  'Kevin Dantas',
  'Lívia Cordeiro',
  'Murilo Sampaio',
];

const RESPOSTAS_PORTAO = [
  'Quero saber o valor da parcela',
  'É pra morar com minha família',
  'Queria ver se dá pra usar o FGTS',
  'Estou procurando 2 quartos perto do metrô',
  'Investimento, pra alugar',
];

type Mensagem = { direcao: DirecaoMensagem; origem: OrigemMensagem; texto: string; aMin: number };
const lead = (texto: string, aMin: number): Mensagem => ({ direcao: 'entrada', origem: 'lead', texto, aMin });
const agente = (texto: string, aMin: number): Mensagem => ({ direcao: 'saida', origem: 'agente', texto, aMin });
const sistema = (texto: string, aMin: number): Mensagem => ({ direcao: 'saida', origem: 'sistema', texto, aMin });
const humano = (texto: string, aMin: number): Mensagem => ({ direcao: 'saida', origem: 'humano', texto, aMin });

type Produto = { id: string; nome: string; persona: string | null; tipologia: string | null };

/**
 * Importa os produtos fictícios e grava as conversas, se ainda não há nenhuma. Pede o admin da
 * plataforma já semeado: os avisos do painel são do tenant dele. Devolve quantas conversas criou.
 */
export async function semearConversasFicticias(
  db: Db,
  cargas: readonly CargaProduto[],
  relogio: Relogio,
): Promise<{ conversas: number }> {
  if (cargas.length < 2) throw new Error('as conversas fictícias pedem ao menos dois produtos');
  const cliente = db.cliente(CTX_SISTEMA);
  const plataforma = await cliente.tenants.findFirst({ where: { tipo: 'plataforma' }, select: { id: true } });
  if (!plataforma) throw new Error('falta o tenant da plataforma: rode o acesso:seed antes');
  const jaSemeado = await cliente.leads.count({ where: { telefone: { startsWith: PREFIXO_TELEFONE_FICTICIO } } });
  if (jaSemeado > 0) return { conversas: 0 };

  const produtos: Produto[] = [];
  for (const carga of cargas) {
    const { produtoId } = await importarProduto(db, carga, relogio);
    const p = await cliente.produtos.findUniqueOrThrow({
      where: { id: produtoId },
      select: {
        id: true,
        nome: true,
        perfisComprador: { where: { padrao: true }, select: { id: true } },
        tipologias: { orderBy: { codigo: 'asc' }, select: { codigo: true }, take: 1 },
      },
    });
    produtos.push({
      id: p.id,
      nome: p.nome,
      persona: p.perfisComprador[0]?.id ?? null,
      tipologia: p.tipologias[0]?.codigo ?? null,
    });
  }

  const agora = relogio.agora();
  return cliente.$transaction(
    async (tx) => {
      const wa =
        (await tx.waAccounts.findUnique({ where: { phoneNumberId: PHONE_NUMBER_ID_SIMULADOR } })) ??
        (await tx.waAccounts.create({
          data: {
            wabaId: PHONE_NUMBER_ID_SIMULADOR,
            phoneNumberId: PHONE_NUMBER_ID_SIMULADOR,
            createdAt: agora,
            updatedAt: agora,
          },
        }));
      const s = new Semeador(tx, agora, wa.id, plataforma.id, produtos);
      await s.triagem();
      await s.conversas();
      return { conversas: s.criadas };
    },
    { timeout: 60_000 },
  );
}

type NovaConversa = {
  nome: string;
  nomeCompleto?: boolean;
  nomePreferido?: string;
  produto?: Produto | null;
  produtoOrigem?: Produto | null;
  mensagens: Mensagem[];
  status?: StatusConversa;
  real?: boolean;
  /** Minutos atrás em que foi para a equipe pela primeira vez. */
  passagemMin?: number;
  enviadaTriagemMin?: number;
  motivoParada?: MotivoParada;
  optOut?: boolean;
  etapaPortao?: EtapaPortao;
  tentativasPortao?: number;
  perguntaPortao?: string;
  respostaPortao?: string;
  nomeOferecidoPortao?: string;
};

class Semeador {
  criadas = 0;
  private proximoTelefone = 1;
  private proximoNome = 0;

  private readonly tx: Transacao;
  private readonly agora: Date;
  private readonly waAccountId: string;
  private readonly tenantPlataforma: string;
  private readonly produtos: Produto[];

  constructor(tx: Transacao, agora: Date, waAccountId: string, tenantPlataforma: string, produtos: Produto[]) {
    this.tx = tx;
    this.agora = agora;
    this.waAccountId = waAccountId;
    this.tenantPlataforma = tenantPlataforma;
    this.produtos = produtos;
  }

  private antes(min: number): Date {
    return new Date(this.agora.getTime() - min * MIN);
  }

  private nome(): string {
    const nome = NOMES[this.proximoNome % NOMES.length]!;
    this.proximoNome++;
    return nome;
  }

  private produto(i: number): Produto {
    return this.produtos[i % this.produtos.length]!;
  }

  async conversa(c: NovaConversa): Promise<{ conversaId: string; leadId: string }> {
    const { tx } = this;
    const telefone = PREFIXO_TELEFONE_FICTICIO + String(this.proximoTelefone++).padStart(7, '0');
    const primeiro = c.nome.split(' ')[0]!;
    const inicio = this.antes(Math.max(...c.mensagens.map((m) => m.aMin)) + 1);
    const entradas = c.mensagens.filter((m) => m.direcao === 'entrada');
    const ultimaEntrada = entradas.length ? this.antes(Math.min(...entradas.map((m) => m.aMin))) : null;
    const real = c.real ?? false;
    // Janela aberta e conversa real: sem os nudges gastos, o agendador mandaria um a cada 2 h.
    const janelaAberta = !!ultimaEntrada && this.agora.getTime() - ultimaEntrada.getTime() < DIA;
    const etapa = c.etapaPortao ?? (real || c.passagemMin !== undefined ? 'aberto' : 'pendente');

    const l = await tx.leads.create({
      data: {
        telefone,
        nomePerfil: primeiro,
        nomeCompleto: c.nomeCompleto ? c.nome : null,
        nomePreferido: c.nomePreferido ?? null,
        createdAt: inicio,
        updatedAt: inicio,
      },
    });
    const conversa = await tx.conversas.create({
      data: {
        leadId: l.id,
        waAccountId: this.waAccountId,
        status: c.status ?? 'ativa',
        dataUltimaEntrada: ultimaEntrada,
        dataOptOut: c.optOut ? ultimaEntrada : null,
        produtoAtivoId: c.produto?.id ?? null,
        produtoOrigemId: c.produtoOrigem?.id ?? null,
        motivoParada: c.motivoParada ?? null,
        dataParada: c.motivoParada ? ultimaEntrada : null,
        nudgesEnviados: real && janelaAberta ? NUDGES_POR_JANELA : 0,
        conversaReal: real,
        dataConversaReal: real || c.enviadaTriagemMin !== undefined ? inicio : null,
        dataPrimeiraPassagem: c.passagemMin !== undefined ? this.antes(c.passagemMin) : null,
        dataEnvioTriagem: c.enviadaTriagemMin !== undefined ? this.antes(c.enviadaTriagemMin) : null,
        etapaPortao: etapa,
        tentativasPortao: c.tentativasPortao ?? 0,
        perguntaPortao: c.perguntaPortao ?? null,
        respostaPortao: c.respostaPortao ?? null,
        nomeOferecidoPortao: c.nomeOferecidoPortao ?? null,
        motivoAberturaPortao: etapa === 'aberto' ? 'respondeu' : null,
        dataAberturaPortao: etapa === 'aberto' ? inicio : null,
        createdAt: inicio,
        updatedAt: this.agora,
      },
    });
    await tx.mensagens.createMany({
      data: c.mensagens.map((m) => {
        const data = this.antes(m.aMin);
        const saida = m.direcao === 'saida';
        return {
          conversaId: conversa.id,
          direcao: m.direcao,
          origem: m.origem,
          texto: m.texto,
          dataWhatsapp: saida ? null : data,
          status: saida ? ('enviada' as const) : null,
          statusEntrega: saida ? ('lida' as const) : null,
          createdAt: data,
          updatedAt: data,
        };
      }),
    });
    this.criadas++;
    return { conversaId: conversa.id, leadId: l.id };
  }

  /** Conversas que não viraram reais: o portão em cada etapa, mais de uma página. */
  async triagem(): Promise<void> {
    const p = (i: number) => this.produto(i);
    const pergunta = (prod: Produto) =>
      `Oi! Que bom que você chamou sobre o ${prod.nome}. O que você mais quer saber dele?`;
    let i = 0;

    // Chegou: a mensagem pronta do anúncio, e o turno ainda não decidiu.
    for (; i < 14; i++) {
      const prod = p(i);
      await this.conversa({
        nome: this.nome(),
        produto: prod,
        produtoOrigem: prod,
        mensagens: [lead(`Olá! Quero saber mais sobre o ${prod.nome}.`, 5 + i * 37)],
      });
    }
    // A pergunta do produto saiu, e o lead não respondeu ainda (ou respondeu uma vez sem dizer nada).
    for (; i < 28; i++) {
      const prod = p(i);
      const a = 20 + (i - 14) * 95;
      await this.conversa({
        nome: this.nome(),
        produto: prod,
        produtoOrigem: prod,
        etapaPortao: 'pergunta',
        tentativasPortao: i % 3 === 0 ? 1 : 0,
        perguntaPortao: pergunta(prod),
        mensagens: [lead(`Olá! Quero saber mais sobre o ${prod.nome}.`, a + 2), sistema(pergunta(prod), a + 1)],
      });
    }
    // Respondeu a pergunta, e falta o nome.
    for (; i < 40; i++) {
      const prod = p(i);
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const resposta = RESPOSTAS_PORTAO[i % RESPOSTAS_PORTAO.length]!;
      const a = 40 + (i - 28) * 130;
      await this.conversa({
        nome,
        produto: prod,
        produtoOrigem: prod,
        etapaPortao: 'nome',
        perguntaPortao: pergunta(prod),
        respostaPortao: resposta,
        nomeOferecidoPortao: primeiro,
        mensagens: [
          lead(`Olá! Quero saber mais sobre o ${prod.nome}.`, a + 10),
          sistema(pergunta(prod), a + 9),
          lead(resposta, a + 1),
          sistema(`Boa! Posso te chamar de ${primeiro}?`, a),
        ],
      });
    }
    // Parou no portão: duas vezes sem responder.
    for (; i < 50; i++) {
      const prod = p(i);
      const a = DIA / MIN / 2 + (i - 40) * 170;
      await this.conversa({
        nome: this.nome(),
        produto: prod,
        produtoOrigem: prod,
        etapaPortao: 'pergunta',
        tentativasPortao: TENTATIVAS_DO_PORTAO,
        perguntaPortao: pergunta(prod),
        mensagens: [
          lead(`Olá! Quero saber mais sobre o ${prod.nome}.`, a + 30),
          sistema(pergunta(prod), a + 29),
          lead('ok', a + 5),
          sistema(pergunta(prod), a + 4),
          lead('👍', a + 1),
        ],
      });
    }
    // Passou pelo portão e o agente atendeu, mas a conversa não virou real.
    for (; i < 60; i++) {
      const prod = p(i);
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const a = (2 * DIA) / MIN + (i - 50) * 210;
      await this.conversa({
        nome,
        nomePreferido: primeiro,
        produto: prod,
        produtoOrigem: prod,
        etapaPortao: 'aberto',
        perguntaPortao: pergunta(prod),
        respostaPortao: 'Só queria ver o preço',
        mensagens: [
          lead(`Olá! Quero saber mais sobre o ${prod.nome}.`, a + 20),
          sistema(pergunta(prod), a + 19),
          lead('Só queria ver o preço', a + 12),
          sistema(`Boa! Posso te chamar de ${primeiro}?`, a + 11),
          lead('pode', a + 6),
          agente(
            `Perfeito, ${primeiro}! As unidades do ${prod.nome} começam com parcelas que cabem em vários perfis de renda. Pra eu te passar o valor certo, você pensa em morar ou investir?`,
            a + 5,
          ),
          lead('vou ver aqui e te falo', a),
        ],
      });
    }
    // A equipe mandou de volta para a Triagem (A49): tem as datas de Conversas, e mesmo assim fica aqui.
    const prod = p(0);
    await this.conversa({
      nome: this.nome(),
      nomePreferido: 'Lu',
      produto: prod,
      passagemMin: 3 * 60,
      enviadaTriagemMin: 60,
      mensagens: [
        lead(`Oi, vi o anúncio do ${prod.nome}`, 5 * 60),
        agente('Oi! Que bom. Você procura para morar ou investir?', 5 * 60 - 1),
        lead('Na verdade eu sou corretora, queria parceria', 4 * 60),
        humano('Oi! Para parcerias, o contato é pelo e-mail comercial. Obrigado!', 3 * 60 - 10),
      ],
    });
  }

  /** Conversas reais, com a equipe, encerradas, com visita e com indicação. */
  async conversas(): Promise<void> {
    const [a, b] = [this.produto(0), this.produto(1)];
    const c = this.produto(2);
    const futuro = (dias: number, horaUtc: number) =>
      new Date(
        Date.UTC(this.agora.getUTCFullYear(), this.agora.getUTCMonth(), this.agora.getUTCDate() + dias, horaUtc),
      );

    const atendimento = (prod: Produto, primeiro: string, a0: number): Mensagem[] => [
      lead(`Oi! Tenho interesse no ${prod.nome}`, a0 + 60),
      agente(`Oi, ${primeiro}! Que bom. Você pensa em morar ou investir?`, a0 + 59),
      lead('Morar, com minha esposa e meu filho', a0 + 50),
      agente('Legal! E qual é mais ou menos a renda da família, somando?', a0 + 49),
      lead('Uns 9 mil', a0 + 40),
      agente(
        `Com essa renda, a unidade de 2 dormitórios do ${prod.nome} se encaixa bem. Quer conhecer o decorado?`,
        a0 + 39,
      ),
    ];

    // Com a equipe: o lead acabou de escrever, com aviso de handoff ainda não visto.
    {
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const { conversaId, leadId } = await this.conversa({
        nome,
        nomeCompleto: true,
        produto: a,
        produtoOrigem: a,
        status: 'com_humano',
        real: true,
        passagemMin: 10,
        mensagens: [...atendimento(a, primeiro, 15), lead('Quero falar com alguém sobre o financiamento', 3)],
      });
      await this.qualificar(leadId, a, 'alto', 'Família de 3, renda de R$ 9 mil, quer morar e usar o FGTS na entrada.');
      await this.dados(leadId, { renda: 9000, prazoMeses: 360 });
      await this.aviso(conversaId, 'handoff', 10);
    }
    // Com a equipe e esperando resposta há mais de 5 min, com visita agendada.
    {
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const { conversaId, leadId } = await this.conversa({
        nome,
        nomeCompleto: true,
        produto: b,
        produtoOrigem: b,
        status: 'com_humano',
        real: true,
        passagemMin: 40,
        mensagens: [
          ...atendimento(b, primeiro, 60),
          lead('Quero sim! Sábado de manhã dá?', 55),
          humano(`Oi, ${primeiro}! Aqui é a equipe. Sábado às 10h está livre, posso confirmar?`, 35),
          lead('Pode confirmar. Preciso levar algum documento?', 20),
        ],
      });
      await this.qualificar(leadId, b, 'alto', 'Casal, renda de R$ 9 mil, quer visitar no sábado.');
      await this.dados(leadId, { renda: 9000, prazoMeses: 300 });
      await this.visita({ leadId, conversaId, produto: b, dataHora: futuro(6, 13), status: 'agendada', nova: true });
    }
    // Com a equipe, já respondida.
    {
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const { leadId } = await this.conversa({
        nome,
        produto: c,
        status: 'com_humano',
        real: true,
        passagemMin: 4 * 60,
        mensagens: [
          ...atendimento(c, primeiro, 5 * 60),
          lead('Aceita permuta com um apartamento menor?', 4 * 60 + 10),
          humano('Oi! A incorporadora avalia permuta caso a caso. Vou te passar com o gerente comercial.', 4 * 60 - 5),
        ],
      });
      await this.qualificar(leadId, c, 'medio', 'Quer dar o apartamento atual como parte do pagamento.');
    }
    // Reais com o agente, na janela, qualificadas; duas com visita agendada no mesmo horário.
    const mesmoHorario = futuro(8, 17);
    for (let i = 0; i < 4; i++) {
      const prod = i < 2 ? a : this.produto(i);
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const a0 = 30 + i * 180;
      const { conversaId, leadId } = await this.conversa({
        nome,
        nomeCompleto: i % 2 === 0,
        nomePreferido: i % 2 === 1 ? primeiro : undefined,
        produto: prod,
        produtoOrigem: prod,
        real: true,
        mensagens: [
          ...atendimento(prod, primeiro, a0),
          lead(i < 2 ? 'Quero! Pode ser quinta à tarde?' : 'Vou conversar com minha esposa e te falo', a0 + 30),
          agente(
            i < 2
              ? `Combinado, ${primeiro}! Visita marcada no ${prod.nome}. Te mando o endereço um dia antes.`
              : 'Claro! Fico à disposição.',
            a0 + 29,
          ),
        ],
      });
      await this.qualificar(
        leadId,
        prod,
        i < 2 ? 'alto' : 'medio',
        i < 2 ? 'Visita marcada; quer 2 dormitórios com vaga.' : 'Decide junto com a esposa; prazo de 6 meses.',
      );
      await this.dados(leadId, { renda: 7000 + i * 1500, prazoMeses: 360 });
      if (i < 2) await this.visita({ leadId, conversaId, produto: prod, dataHora: mesmoHorario, status: 'agendada' });
    }
    // Real, mas fora da janela: só sai por template.
    {
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      await this.conversa({
        nome,
        produto: b,
        real: true,
        mensagens: atendimento(b, primeiro, (3 * DIA) / MIN),
      });
    }
    // Encerradas: desqualificado e opt-out.
    {
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const { leadId } = await this.conversa({
        nome,
        produto: a,
        status: 'encerrada',
        motivoParada: 'desqualificado',
        real: true,
        mensagens: [
          lead(`Oi, quanto custa o ${a.nome}?`, (2 * DIA) / MIN + 30),
          agente(`Oi, ${primeiro}! Você pensa em morar ou investir?`, (2 * DIA) / MIN + 29),
          lead('Morar. Minha renda é de 1.500', (2 * DIA) / MIN + 20),
          agente(
            'Entendi. Hoje as unidades pedem uma renda maior, mas posso te avisar se surgir uma condição nova.',
            (2 * DIA) / MIN + 19,
          ),
        ],
      });
      await this.tx.qualificacoes.create({
        data: {
          leadId,
          produtoId: a.id,
          status: 'desqualificado',
          motivoDesqualificacao: 'Renda abaixo da mínima do produto',
          categoriasElegiveis: [],
          createdAt: this.agora,
          updatedAt: this.agora,
        },
      });
    }
    await this.conversa({
      nome: this.nome(),
      produto: c,
      status: 'encerrada',
      motivoParada: 'opt_out',
      optOut: true,
      real: true,
      mensagens: [
        lead(`Oi, vi o ${c.nome}`, (3 * DIA) / MIN),
        agente('Oi! Você pensa em morar ou investir?', (3 * DIA) / MIN - 1),
        lead('Não quero mais receber mensagens', (3 * DIA) / MIN - 60),
        agente('Tudo bem, não vou mais te mandar mensagens. Obrigado!', (3 * DIA) / MIN - 61),
      ],
    });
    // Indicações (A37): uma nova, com o produto de origem, e uma já vista, sem origem.
    {
      const { conversaId } = await this.conversa({
        nome: this.nome(),
        produtoOrigem: b,
        real: true,
        mensagens: [
          lead(`Oi! Vi o ${b.nome}, mas preciso de 3 quartos`, 90),
          agente('Entendi! Esse produto não tem 3 dormitórios. Vou ver com a equipe outra opção pra você.', 89),
        ],
      });
      await this.aviso(conversaId, 'indicacao_pendente', 89, { motivo: 'produto_nao_serve', produtoOrigemId: b.id });
    }
    {
      const { conversaId } = await this.conversa({
        nome: this.nome(),
        real: true,
        mensagens: [
          lead('Oi, vocês têm apartamento na zona sul?', 26 * 60),
          agente('Oi! Vou ver com a equipe o que temos na região e já te falo.', 26 * 60 - 1),
        ],
      });
      await this.aviso(conversaId, 'indicacao_pendente', 26 * 60 - 1, { motivo: 'sem_produto' }, true);
    }
    // Visitas que já passaram, uma em cada status.
    const passadas: { status: StatusVisita; texto: string }[] = [
      { status: 'realizada', texto: 'Adorei o decorado! Vou ver a documentação.' },
      { status: 'nao_compareceu', texto: 'Desculpa, tive um imprevisto no dia' },
      { status: 'cancelada', texto: 'Preciso cancelar a visita, viajei' },
      { status: 'sem_resultado', texto: 'Ok, obrigado' },
    ];
    for (const [i, v] of passadas.entries()) {
      const prod = this.produto(i);
      const nome = this.nome();
      const primeiro = nome.split(' ')[0]!;
      const a0 = ((3 + i) * DIA) / MIN;
      const { conversaId, leadId } = await this.conversa({
        nome,
        nomeCompleto: true,
        produto: prod,
        real: true,
        mensagens: [...atendimento(prod, primeiro, a0), lead(v.texto, a0 - 24 * 60)],
      });
      await this.qualificar(leadId, prod, 'medio', 'Visitou o decorado.');
      await this.visita({
        leadId,
        conversaId,
        produto: prod,
        dataHora: new Date(this.agora.getTime() - (2 + i) * DIA),
        status: v.status,
      });
    }
  }

  private async qualificar(leadId: string, prod: Produto, nivel: NivelIntencao, resumo: string): Promise<void> {
    await this.tx.qualificacoes.create({
      data: {
        leadId,
        produtoId: prod.id,
        status: 'qualificado',
        perfilCompradorId: prod.persona,
        tipologiaInteresse: prod.tipologia,
        categoriasElegiveis: [],
        sinaisInteresse: ['motivacao', 'recursos'],
        nivelIntencao: nivel,
        resumo,
        valoriza: 'Localização perto do trabalho e varanda',
        objecoes: ['Achou o condomínio alto'],
        pontosVerificar: ['Confirmar se vai usar o FGTS'],
        abordagemSugerida: 'Mostrar a simulação com o FGTS na entrada.',
        createdAt: this.agora,
        updatedAt: this.agora,
      },
    });
    // Quem qualificou deu os dados: o painel do lead nunca vem vazio para um qualificado.
    await this.dados(leadId, { renda: 8000, prazoMeses: 360 });
  }

  /** Grava os dados do lead, ou troca a renda e o prazo dos que já tem. */
  private async dados(leadId: string, d: { renda: number; prazoMeses: number }): Promise<void> {
    await this.tx.dadosLead.upsert({
      where: { leadId },
      update: { renda: d.renda, prazoMeses: d.prazoMeses },
      create: {
        leadId,
        finalidade: 'morar',
        usoPretendido: 'moradia',
        paraQuem: 'Para a família',
        motivacao: 'Sair do aluguel',
        situacaoMoradia: 'Aluguel',
        regioes: ['Lapa', 'Pinheiros'],
        renda: d.renda,
        prazoMeses: d.prazoMeses,
        formaPagamento: 'financiado',
        fgtsOuEntrada: 'FGTS de uns R$ 30 mil',
        possuiImovel: false,
        createdAt: this.agora,
        updatedAt: this.agora,
      },
    });
  }

  private async visita(v: {
    leadId: string;
    conversaId: string;
    produto: Produto;
    dataHora: Date;
    status: StatusVisita;
    nova?: boolean;
  }): Promise<void> {
    const passada = v.dataHora < this.agora;
    // A visita que já passou tem os envios feitos; a agendada fica longe o bastante para não vencer nenhum.
    const envio = passada ? v.dataHora : null;
    const visita = await this.tx.visitas.create({
      data: {
        leadId: v.leadId,
        produtoId: v.produto.id,
        conversaId: v.conversaId,
        dataHora: v.dataHora,
        status: v.status,
        dataEnvioConfirmacao: envio,
        dataEnvioLembrete: envio,
        dataEnvioVerificacao1: envio,
        dataEnvioVerificacao2: envio,
        // Agendada antes de acontecer: a lista mostra quando foi marcada.
        createdAt: passada ? new Date(v.dataHora.getTime() - 3 * DIA) : this.antes(60),
        updatedAt: this.agora,
      },
    });
    const resultado = {
      realizada: { origem: 'equipe', resultado: 'realizada', impressao: 'positiva', motivo: null },
      nao_compareceu: { origem: 'lead', resultado: 'nao_compareceu', impressao: null, motivo: 'Imprevisto no dia' },
      cancelada: { origem: 'lead', resultado: 'cancelada', impressao: null, motivo: 'Viagem' },
    } as const;
    if (v.status in resultado) {
      const r = resultado[v.status as keyof typeof resultado];
      await this.tx.resultadosVisita.create({
        data: { visitaId: visita.id, ...r, dataRelato: this.agora, createdAt: this.agora, updatedAt: this.agora },
      });
    }
    if (v.nova) {
      await this.tx.notificacoes.create({
        data: {
          tenantId: this.tenantPlataforma,
          conversaId: v.conversaId,
          visitaId: visita.id,
          tipo: 'visita_nova',
          createdAt: this.antes(30),
          updatedAt: this.antes(30),
        },
      });
    }
  }

  private async aviso(
    conversaId: string,
    tipo: 'handoff' | 'indicacao_pendente',
    aMin: number,
    payload?: Record<string, string>,
    visto = false,
  ): Promise<void> {
    await this.tx.notificacoes.create({
      data: {
        tenantId: this.tenantPlataforma,
        conversaId,
        tipo,
        payload,
        vistaEm: visto ? this.antes(aMin - 5) : null,
        createdAt: this.antes(aMin),
        updatedAt: this.antes(aMin),
      },
    });
  }
}
