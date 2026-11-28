module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/adapters/**/*.test.ts'],
  transform: { '^.+\\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'], configFile: false }] },
  testTimeout: 15000,
  coverageThreshold: { global: { lines: 80, branches: 75 } },
  collectCoverageFrom: ['src/modules/**/data/remote/{Supabase*Source.ts,validation.ts}', 'src/modules/auth/data/**/*.ts', 'src/modules/tenancy/data/**/*.ts'],
};
