'use client';
// O token do convite chega no fragmento do endereço (#...). Ele é lido aqui, tirado da barra
// de endereço e guardado só na memória desta página; vai ao servidor no corpo das requisições.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Estado =
  | { fase: 'carregando' }
  | { fase: 'invalido' }
  | { fase: 'bloqueado'; esperaSeg: number }
  | { fase: 'sem_conexao' }
  | { fase: 'pronto'; email: string; tenant: string };

const CONVITE_INVALIDO =
  'Este convite não vale mais. Ele pode ter expirado, já ter sido usado ou ter sido cancelado. Peça um novo convite a quem convidou você.';

function mensagemDeBloqueio(esperaSeg: number): string {
  if (!esperaSeg) return 'Muitas tentativas. Tente de novo mais tarde.';
  const minutos = Math.ceil(esperaSeg / 60);
  return `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`;
}

const postar = (rota: string, corpo: unknown) =>
  fetch(`/api/convite/${rota}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  }).catch(() => null);

/** Lê o token do endereço, tira ele de lá e pergunta ao servidor de quem é o convite. */
async function abrirConvite(token: { current: string }): Promise<{ estado: Estado; nome: string }> {
  token.current = window.location.hash.slice(1);
  // O token sai do endereço: não fica no histórico nem em quem copiar a URL.
  window.history.replaceState(null, '', window.location.pathname);
  const com = (estado: Estado, nome = '') => ({ estado, nome });
  if (!token.current) return com({ fase: 'invalido' });
  const r = await postar('consultar', { token: token.current });
  if (!r) return com({ fase: 'sem_conexao' });
  // O corpo é sempre lido até o fim, para a conexão não ficar aberta.
  const corpo = (await r.json().catch(() => null)) as { email?: string; tenant?: string; nome?: string | null } | null;
  if (r.status === 429) return com({ fase: 'bloqueado', esperaSeg: Number(r.headers.get('x-retry-after')) });
  if (!r.ok || !corpo?.email || !corpo.tenant) return com({ fase: 'invalido' });
  return com({ fase: 'pronto', email: corpo.email, tenant: corpo.tenant }, corpo.nome ?? '');
}

export function Formulario({ tamanhoMinimoSenha }: { tamanhoMinimoSenha: number }) {
  const token = useRef('');
  const consulta = useRef<ReturnType<typeof abrirConvite> | null>(null);
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let ativo = true;
    // Uma consulta só, mesmo que o React monte o componente duas vezes em desenvolvimento.
    consulta.current ??= abrirConvite(token);
    void consulta.current.then((aberto) => {
      if (!ativo) return;
      setNome(aberto.nome);
      setEstado(aberto.estado);
    });
    return () => {
      ativo = false;
    };
  }, []);

  async function concluir(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (senha.length < tamanhoMinimoSenha)
      return setErro(`A senha precisa de pelo menos ${tamanhoMinimoSenha} caracteres.`);
    if (senha !== confirmacao) return setErro('As duas senhas não são iguais.');
    setEnviando(true);
    const r = await postar('aceitar', { token: token.current, nome, senha });
    if (r?.ok) {
      window.location.assign('/login?convite=aceito');
      return;
    }
    setEnviando(false);
    if (!r) return setErro('Sem conexão com o servidor. Tente de novo.');
    const { erro: codigo } = (await r.json().catch(() => ({}))) as { erro?: string };
    if (r.status === 429) return setErro(mensagemDeBloqueio(Number(r.headers.get('x-retry-after'))));
    if (codigo === 'senha_invalida') return setErro(`A senha precisa ter de ${tamanhoMinimoSenha} a 128 caracteres.`);
    if (codigo === 'nome_invalido') return setErro('Informe o seu nome, com até 120 caracteres.');
    if (codigo === 'convite_invalido') return setEstado({ fase: 'invalido' });
    setErro('Não foi possível concluir o cadastro. Tente de novo.');
  }

  if (estado.fase !== 'pronto') {
    const texto = {
      carregando: 'Conferindo o convite...',
      invalido: CONVITE_INVALIDO,
      sem_conexao: 'Sem conexão com o servidor. Recarregue a página pelo link do e-mail.',
      bloqueado: mensagemDeBloqueio(estado.fase === 'bloqueado' ? estado.esperaSeg : 0),
    }[estado.fase];
    return (
      <p
        role={estado.fase === 'carregando' ? 'status' : 'alert'}
        className="px-6 py-6 text-sm leading-relaxed text-muted-foreground"
      >
        {texto}
      </p>
    );
  }

  return (
    <form onSubmit={concluir} className="space-y-5 px-6 py-6">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Você foi convidado para o painel como parte de <span className="text-foreground">{estado.tenant}</span>. Crie a
        sua senha para entrar.
      </p>
      <div className="space-y-2">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" type="email" name="email" autoComplete="username" value={estado.email} readOnly />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nome">Nome</Label>
        <Input
          id="nome"
          name="nome"
          autoComplete="name"
          required
          maxLength={120}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="senha">Senha</Label>
        <Input
          id="senha"
          type="password"
          name="senha"
          autoComplete="new-password"
          required
          minLength={tamanhoMinimoSenha}
          maxLength={128}
          aria-describedby="senha-dica"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        <p id="senha-dica" className="text-xs text-muted-foreground">
          Pelo menos {tamanhoMinimoSenha} caracteres.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmacao">Repita a senha</Label>
        <Input
          id="confirmacao"
          type="password"
          name="confirmacao"
          autoComplete="new-password"
          required
          maxLength={128}
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
        />
      </div>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={enviando}>
        {enviando ? 'Concluindo...' : 'Concluir cadastro'}
      </Button>
    </form>
  );
}
