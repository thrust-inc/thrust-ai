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

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', '**/generated/**', '**/next-env.d.ts'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  { files: ['apps/**/*.{ts,tsx}'], rules: fronteiraDoDomain },
);
