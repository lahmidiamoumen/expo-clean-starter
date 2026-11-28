import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  dialect: 'sqlite', driver: 'expo',
  schema: ['./src/modules/stock/data/local/stock.schema.ts', './src/shared/data/sync/outbox.schema.ts'],
  out: './drizzle',
});
