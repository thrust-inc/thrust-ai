// Arquivos de produto dos testes. O Torre Bela Vista vem do catálogo real, em packages/domain/catalogo.
// O Jardim Aurora e o Mirante do Rio são fictícios e só existem aqui, como massa de teste: ficam em
// test/catalogo e não entram no import do catálogo.
export const urlDoProduto = (nome: string) =>
  new URL(nome.startsWith('ficticio-') ? `./catalogo/${nome}` : `../catalogo/${nome}`, import.meta.url);
