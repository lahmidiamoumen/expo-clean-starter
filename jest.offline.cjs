module.exports = {
  moduleNameMapper: { '^drizzle-orm/expo-sqlite$': '<rootDir>/node_modules/drizzle-orm/expo-sqlite/driver.cjs' },
  testEnvironment: 'node', testMatch: ['<rootDir>/tests/offline/**/*.test.ts'],
  transform: { '^.+\\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'], configFile: false }] },
  testTimeout: 15000,
  coverageThreshold: { global: { lines: 90, branches: 75 } },
  collectCoverageFrom: ['src/modules/**/data/{*Repository.ts,local/**/*.ts,sync/**/*.ts}',
    'src/modules/**/data/stockProtocol.ts',
    'src/modules/**/data/remote/InMemory*Source.ts',
    '!src/modules/auth/data/**', '!src/modules/tenancy/data/**'],
};
