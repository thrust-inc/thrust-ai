'use client';
// Pessoas de uma empresa e os convites em aberto. Cada ação vai a uma rota do painel, e a
// lista é lida de novo do servidor em seguida.
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { FaixaMetricas } from '@/components/painel/faixa-metricas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatarDataHora } from '@/lib/formato';
import { chamar } from '../acoes.ts';

type Papel = { id: string; nome: string };
type Usuario = { userId: string; nome: string; email: string; papelId: string; administrador: boolean; voce: boolean };
type Convite = {
  id: string;
  email: string;
  nome: string | null;
  papel: string | null;
  enviadoEm: string | null;
  expiraEm: string | null;
  expirado: boolean;
  falhou: boolean;
  convidadoPor: string;
};

const COLUNAS =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]';

function SeletorDePapel({
  id,
  papeis,
  valor,
  aoMudar,
  desabilitado,
  rotulo,
}: {
  id?: string;
  papeis: Papel[];
  valor: string;
  aoMudar: (papelId: string) => void;
  desabilitado?: boolean;
  rotulo: string;
}) {
  return (
    <Select value={valor} onValueChange={aoMudar} disabled={desabilitado}>
      <SelectTrigger id={id} aria-label={rotulo} className="w-full">
        <SelectValue placeholder="Escolha o papel" />
      </SelectTrigger>
      <SelectContent>
        {papeis.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.nome}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function estadoDoConvite(c: Convite): { rotulo: string; variante: 'secondary' | 'warning'; detalhe: string } {
  if (c.falhou) return { rotulo: 'Falha no envio', variante: 'warning', detalhe: 'O e-mail não pôde ser enviado.' };
  if (c.expirado) return { rotulo: 'Expirado', variante: 'warning', detalhe: 'Reenvie para gerar um link novo.' };
  if (!c.enviadoEm) return { rotulo: 'Enviando', variante: 'secondary', detalhe: 'O e-mail sai em instantes.' };
  return {
    rotulo: 'Enviado',
    variante: 'secondary',
    detalhe: c.expiraEm ? `Vale até ${formatarDataHora(c.expiraEm)}` : `Enviado em ${formatarDataHora(c.enviadoEm)}`,
  };
}

export function Pessoas({
  tenantId,
  empresa,
  papeis,
  usuarios,
  convites,
}: {
  tenantId: string;
  empresa: string;
  papeis: Papel[];
  usuarios: Usuario[];
  convites: Convite[];
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [convidando, setConvidando] = useState(false);
  const [removendo, setRemovendo] = useState<Usuario | null>(null);
  const [email, setEmail] = useState('');
  const [nome, setNome] = useState('');
  const [papelId, setPapelId] = useState('');
  const base = `/api/tenants/${tenantId}`;

  async function acao(caminho: string, metodo: 'POST' | 'PATCH' | 'DELETE', corpo?: unknown, sucesso?: string) {
    setOcupado(true);
    const ok = await chamar(`${base}/${caminho}`, metodo, corpo);
    if (ok && sucesso) toast.success(sucesso);
    router.refresh();
    setOcupado(false);
    return ok;
  }

  async function convidar(e: FormEvent) {
    e.preventDefault();
    if (!papelId) return void toast.error('Escolha o papel da pessoa.');
    if (await acao('convites', 'POST', { email, nome, papelId }, 'Convite criado. O e-mail sai em instantes.')) {
      setConvidando(false);
      setEmail('');
      setNome('');
      setPapelId('');
    }
  }

  async function remover() {
    if (!removendo) return;
    if (await acao(`usuarios/${removendo.userId}`, 'DELETE', undefined, 'Acesso removido.')) setRemovendo(null);
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="truncate text-xl leading-tight">{empresa}</h2>
            <p className="text-sm text-muted-foreground">Pessoas com acesso ao painel.</p>
          </div>
          <Button type="button" onClick={() => setConvidando(true)}>
            Convidar pessoa
          </Button>
        </div>
        <FaixaMetricas
          className="border-b border-border"
          itens={[
            { rotulo: 'Pessoas', valor: usuarios.length },
            { rotulo: 'Convites em aberto', valor: convites.length },
          ]}
        />
        <div className={`${COLUNAS} label-mono border-b border-border py-2.5 text-muted-foreground`}>
          <span>Pessoa</span>
          <span className="hidden md:block">Papel</span>
          <span className="sr-only">Ações</span>
        </div>
        <ul className="divide-y divide-border">
          {usuarios.map((u) => (
            <li key={u.userId} className={`${COLUNAS} py-3.5`}>
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate text-sm font-medium">
                  <span className="truncate">{u.nome}</span>
                  {u.voce && <Badge>Você</Badge>}
                </p>
                <p className="truncate text-xs text-muted-foreground">{u.email}</p>
              </div>
              <div className="max-md:order-last max-md:col-span-2">
                <SeletorDePapel
                  papeis={papeis}
                  valor={u.papelId}
                  rotulo={`Papel de ${u.nome}`}
                  desabilitado={u.voce || ocupado}
                  aoMudar={(novo) => void acao(`usuarios/${u.userId}`, 'PATCH', { papelId: novo }, 'Papel alterado.')}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={u.voce || ocupado}
                onClick={() => setRemovendo(u)}
              >
                Remover
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="border-b border-border px-4 py-4 sm:px-6">
          <h2 className="text-xl leading-tight">Convites em aberto</h2>
          <p className="text-sm text-muted-foreground">
            O link do e-mail vale por 72 horas e só pode ser usado uma vez.
          </p>
        </div>
        {convites.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground">Nenhum convite em aberto.</p>
        ) : (
          <ul className="divide-y divide-border">
            {convites.map((c) => {
              const estado = estadoDoConvite(c);
              return (
                <li key={c.id} className={`${COLUNAS} py-3.5`}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.email}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.papel ?? 'Sem papel'} · convidado por {c.convidadoPor}
                    </p>
                  </div>
                  <div className="min-w-0 space-y-1 max-md:order-last max-md:col-span-2">
                    <Badge variant={estado.variante}>{estado.rotulo}</Badge>
                    <p className="truncate text-xs text-muted-foreground">{estado.detalhe}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={ocupado}
                      onClick={() => void acao(`convites/${c.id}/reenviar`, 'POST', undefined, 'Convite reenviado.')}
                    >
                      Reenviar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={ocupado}
                      onClick={() => void acao(`convites/${c.id}/revogar`, 'POST', undefined, 'Convite revogado.')}
                    >
                      Revogar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog open={convidando} onOpenChange={setConvidando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convidar pessoa</DialogTitle>
            <DialogDescription>
              A pessoa recebe um e-mail com o link para concluir o cadastro e criar a própria senha.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={convidar} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="convite-email">E-mail</Label>
              <Input
                id="convite-email"
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convite-nome">Nome (opcional)</Label>
              <Input
                id="convite-nome"
                maxLength={120}
                autoComplete="off"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="convite-papel">Papel</Label>
              <SeletorDePapel id="convite-papel" papeis={papeis} valor={papelId} aoMudar={setPapelId} rotulo="Papel" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConvidando(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={ocupado}>
                {ocupado ? 'Enviando...' : 'Enviar convite'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={removendo !== null} onOpenChange={(aberto) => !aberto && setRemovendo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover acesso</DialogTitle>
            <DialogDescription>
              {removendo?.nome} deixa de acessar o painel agora, e os convites que essa pessoa fez são revogados.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemovendo(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={ocupado} onClick={() => void remover()}>
              Remover acesso
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
