import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACOTE } from '../../src/index.ts';

test('o pacote carrega', () => assert.ok(PACOTE));
