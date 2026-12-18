/**
 * Dedicated Jest config for the heavy end-to-end integration suite.
 * Kept separate so `npm test` (jest --watchAll) does not pick these up.
 *
 * Run with: npm run test:integration
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: __dirname,
  testMatch: ['<rootDir>/tests/integration/**/*.e2e.js'],
  testTimeout: 240000,
  maxWorkers: 1,
  forceExit: true,
  verbose: true,
};
