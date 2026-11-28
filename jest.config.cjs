const { readdirSync, existsSync } = require('node:fs');
const layers = readdirSync('src/modules').flatMap(name => ['domain', 'application']
  .map(layer => './src/modules/' + name + '/' + layer + '/').filter(existsSync));
module.exports = {
  preset: 'jest-expo', testMatch: ['<rootDir>/tests/unit/**/*.test.ts'],
  collectCoverageFrom: ['src/modules/**/domain/**/*.ts', 'src/modules/**/application/**/*.ts',
    'src/shared/domain/**/*.ts', '!**/api.ts', '!**/ports/**'],
  coverageThreshold: {
    ...Object.fromEntries(layers.map(path => [path, { branches: 90, lines: 90 }])),
    './src/shared/domain/': { branches: 90, lines: 90 },
  },
};
