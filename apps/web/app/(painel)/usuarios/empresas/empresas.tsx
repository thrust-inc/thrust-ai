'use client';
// Empresas (tenants) da plataforma. Só a Thrust vê esta tela. Cada empresa nova já sai com o
// papel Administrador e o convite da primeira pessoa.
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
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
import { chamar } from '../acoes.ts';

type Empresa = { id: string; nome: string; tipo: string; usuarios: number; convitesPendentes: number };

const ROTULO_DO_TIPO: Record<string, string> = {
  plataforma: 'Plataforma',
  incorporadora: 'Incorporadora',
  imobiliaria: 'Imobiliária',
  corretor: 'Corretor',
};
const TIPOS_DE_CLIENTE = ['incorporadora', 'imobiliaria', 'corretor'];

const COLUNAS =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 sm:px-6 md:grid-cols-[minmax(0,1.4fr)_8rem_8rem_auto]';

const VAZIO = { nome: '', tipo: '', emailAdmin: '', nomeAdmin: '' };

export function Empresas({ empresas }: { empresas: Empresa[] }) {
  const router = useRouter();
  const [criando, setCriando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [nova, setNova] = useState(VAZIO);

  async function criar(e: FormEvent) {
    e.preventDefault();
    if (!nova.tipo) return void toast.error('Escolha o tipo da empresa.');
    setOcupado(true);
    const ok = await chamar('/api/tenants', 'POST', nova);
    if (ok) {
      toast.success('Empresa criada. O convite do administrador sai em instantes.');
      setCriando(false);
      setNova(VAZIO);
    }
    router.refresh();
    setOcupado(false);
  }

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-xl leading-tight">Empresas</h2>
            <p className="text-sm text-muted-foreground">Cada empresa tem as suas pessoas e os seus papéis.</p>
          </div>
          <Button type="button" onClick={() => setCriando(true)}>
            Nova empresa
          </Button>
        </div>
        <div className={`${COLUNAS} label-mono border-b border-border py-2.5 text-muted-foreground`}>
          <span>Empresa</span>
          <span className="hidden md:block">Pessoas</span>
          <span className="hidden md:block">Convites</span>
          <span className="sr-only">Ações</span>
        </div>
        <ul className="divide-y divide-border">
          {empresas.map((e) => (
            <li key={e.id} className={`${COLUNAS} py-3.5`}>
              <div className="min-w-0 space-y-1">
                <p className="truncate text-sm font-medium">{e.nome}</p>
                <Badge variant="outline">{ROTULO_DO_TIPO[e.tipo] ?? e.tipo}</Badge>
              </div>
              <p className="text-sm tabular-nums max-md:hidden">{e.usuarios}</p>
              <p className="text-sm tabular-nums max-md:hidden">{e.convitesPendentes}</p>
              <Button asChild variant="outline" size="sm">
                <Link href={`/usuarios/pessoas?empresa=${e.id}`}>Gerir pessoas</Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={criando} onOpenChange={setCriando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova empresa</DialogTitle>
            <DialogDescription>
              A empresa é criada com o papel Administrador, e a primeira pessoa recebe o convite por e-mail.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={criar} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="empresa-nome">Nome da empresa</Label>
              <Input
                id="empresa-nome"
                required
                maxLength={120}
                autoComplete="off"
                value={nova.nome}
                onChange={(e) => setNova({ ...nova, nome: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="empresa-tipo">Tipo</Label>
              <Select value={nova.tipo} onValueChange={(tipo) => setNova({ ...nova, tipo })}>
                <SelectTrigger id="empresa-tipo" className="w-full">
                  <SelectValue placeholder="Escolha o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_DE_CLIENTE.map((tipo) => (
                    <SelectItem key={tipo} value={tipo}>
                      {ROTULO_DO_TIPO[tipo]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="empresa-email">E-mail do administrador</Label>
              <Input
                id="empresa-email"
                type="email"
                required
                autoComplete="off"
                value={nova.emailAdmin}
                onChange={(e) => setNova({ ...nova, emailAdmin: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="empresa-admin">Nome do administrador (opcional)</Label>
              <Input
                id="empresa-admin"
                maxLength={120}
                autoComplete="off"
                value={nova.nomeAdmin}
                onChange={(e) => setNova({ ...nova, nomeAdmin: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCriando(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={ocupado}>
                {ocupado ? 'Criando...' : 'Criar empresa'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
