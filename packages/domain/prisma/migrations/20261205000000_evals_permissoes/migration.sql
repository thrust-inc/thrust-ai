-- Permissões do usuário das evals (plano, seção Evals). O usuário `evals` é criado à mão só no
-- staging (docs/staging.md), com acesso apenas às tabelas das evals: o runner grava a execução e os
-- resultados, soma os tokens e o relatório lê. Onde o usuário não existe (local, testes, produção),
-- a migration não faz nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'evals') THEN
    GRANT USAGE ON SCHEMA public TO evals;
    GRANT SELECT, INSERT, UPDATE ON "ExecucoesEval", "ResultadosEval" TO evals;
  END IF;
END
$$;
