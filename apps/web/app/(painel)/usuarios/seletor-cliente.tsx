'use client';
import { usePathname, useRouter } from 'next/navigation';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Só a Thrust vê: escolhe o cliente que a página mostra. A escolha fica no endereço. */
export function SeletorDeCliente({ atual, opcoes }: { atual: string; opcoes: { id: string; nome: string }[] }) {
  const router = useRouter();
  const caminho = usePathname();
  if (opcoes.length === 0) return null;
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor="cliente" className="label-mono text-muted-foreground">
        Cliente
      </Label>
      <Select value={atual} onValueChange={(id) => router.push(`${caminho}?cliente=${id}`)}>
        <SelectTrigger id="cliente" className="min-w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {opcoes.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.nome}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
