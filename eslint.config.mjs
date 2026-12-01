// @ts-check
import tseslint from 'typescript-eslint';

// O DOMAIN é o único caminho de escrita: os apps não falam com o banco direto.
const fronteiraDoDomain = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['@prisma/*', 'prisma', 'pg'],
          message: 'Os apps acessam o banco só pelas funções de @thrust/domain.',
        },
        {
          group: ['**/generated/prisma/**', '@thrust/domain/*'],
          message: 'Importe só a API pública de @thrust/domain.',
        },
      ],
    },
  ],
};

// Dentro do DOMAIN, um módulo só enxerga o index.ts dos outros. O base/ é a
// infraestrutura comum e não depende de nenhum módulo.
const fronteiraDosModulos = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['../*/*.ts', '!../*/index.ts'],
          message: 'Importe outro módulo do domain só pelo index.ts dele.',
        },
      ],
    },
  ],
};
const baseSemModulos = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [{ group: ['../*/*.ts'], message: 'O base/ não importa os módulos do domain.' }],
    },
  ],
};

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', '**/generated/**', '**/next-env.d.ts'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  { files: ['apps/**/*.{ts,tsx}'], rules: fronteiraDoDomain },
  { files: ['packages/domain/src/*/**/*.ts'], rules: fronteiraDosModulos },
  { files: ['packages/domain/src/base/**/*.ts'], rules: baseSemModulos },
);
