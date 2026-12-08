'use client';
// Papéis de uma empresa: o nome e as permissões de cada um. O papel Administrador e os papéis
// do sistema aparecem, mas não são editáveis.
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { chamar, rotuloDaPermissao } from '../acoes.ts';

type Papel = {
  id: string;
  nome: string;
  administrador: boolean;
  protegido: boolean;
  permissoes: string[];
  usuarios: number;
};

/** O papel em edição: sem id, é um papel novo. */
type Edicao = { id: string | null; nome: string; permissoes: string[] };

export function Papeis({
  tenantId,
  disponiveis,
  minhas,
  papeis,
}: {
  tenantId: string;
  disponiveis: string[];
  minhas: string[];
  papeis: Papel[];
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [removendo, setRemovendo] = useState<Papel | null>(null);
  const base = `/api/tenants/${tenantId}/papeis`;

  async function acao(caminho: string, metodo: 'POST' | 'PUT' | 'DELETE', corpo: unknown, sucesso: string) {
    setOcupado(true);
    const ok = await chamar(caminho, metodo, corpo);
    if (ok) toast.success(sucesso);
    router.refresh();
    setOcupado(false);
    return ok;
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!edicao) return;
    const corpo = { nome: edicao.nome, permissoes: edicao.permissoes };
    const ok = edicao.id
      ? await acao(`${base}/${edicao.id}`, 'PUT', corpo, 'Papel alterado.')
      : await acao(base, 'POST', corpo, 'Papel criado.');
    if (ok) setEdicao(null);
  }

  async function remover() {
    if (!removendo) return;
    if (await acao(`${base}/${removendo.id}`, 'DELETE', undefined, 'Papel removido.')) setRemovendo(null);
  }

  function alternar(chave: string, marcada: boolean) {
    setEdicao((atual) =>
      atual
        ? { ...atual, permissoes: marcada ? [...atual.permissoes, chave] : atual.permissoes.filter((p) => p !== chave) }
        : atual,
    );
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-xl leading-tight">Papéis</h2>
            <p className="text-sm text-muted-foreground">O que cada pessoa pode fazer no painel.</p>
          </div>
          <Button type="button" onClick={() => setEdicao({ id: null, nome: '', permissoes: [] })}>
            Novo papel
          </Button>
        </div>
        <ul className="divide-y divide-border">
          {papeis.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6">
              <div className="min-w-0 space-y-2">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {p.nome}
                  {p.protegido && <Badge>Protegido</Badge>}
                  <span className="text-xs font-normal text-muted-foreground">
                    {p.usuarios} {p.usuarios === 1 ? 'pessoa' : 'pessoas'}
                  </span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {p.administrador ? (
                    <Badge variant="outline">Todas as permissões</Badge>
                  ) : p.permissoes.length === 0 ? (
                    <span className="text-xs text-muted-foreground">Sem permissões</span>
                  ) : (
                    p.permissoes.map((chave) => (
                      <Badge key={chave} variant="outline">
                        {rotuloDaPermissao(chave)}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
              {!p.protegido && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={ocupado}
                    onClick={() => setEdicao({ id: p.id, nome: p.nome, permissoes: p.permissoes })}
                  >
                    Editar
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => setRemovendo(p)}>
                    Remover
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={edicao !== null} onOpenChange={(aberto) => !aberto && setEdicao(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{edicao?.id ? 'Editar papel' : 'Novo papel'}</DialogTitle>
            <DialogDescription>
              A mudança vale na hora para quem tem o papel. Você só marca o que o seu próprio papel permite.
            </DialogDescription>
          </DialogHeader>
          {edicao && (
            <form onSubmit={salvar} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="papel-nome">Nome</Label>
                <Input
                  id="papel-nome"
                  required
                  maxLength={60}
                  autoComplete="off"
                  value={edicao.nome}
                  onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
                />
              </div>
              <fieldset className="space-y-3">
                <legend className="label-mono mb-3 text-muted-foreground">Permissões</legend>
                {disponiveis.map((chave) => {
                  const id = `permissao-${chave}`;
                  return (
                    <div key={chave} className="flex items-center gap-3">
                      <Checkbox
                        id={id}
                        checked={edicao.permissoes.includes(chave)}
                        disabled={!minhas.includes(chave)}
                        onCheckedChange={(marcada) => alternar(chave, marcada === true)}
                      />
                      <Label htmlFor={id} className="font-normal">
                        {rotuloDaPermissao(chave)}
                      </Label>
                    </div>
                  );
                })}
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEdicao(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={ocupado}>
                  {ocupado ? 'Salvando...' : 'Salvar'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={removendo !== null} onOpenChange={(aberto) => !aberto && setRemovendo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover papel</DialogTitle>
            <DialogDescription>
              O papel {removendo?.nome} deixa de existir. Só é possível remover um papel sem pessoas e sem convites em
              aberto.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRemovendo(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={ocupado} onClick={() => void remover()}>
              Remover papel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
