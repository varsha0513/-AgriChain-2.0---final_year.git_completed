module.exports = {
  testEnvironment: 'node',
  rootDir: __dirname,
  testMatch: ['<rootDir>/tests/integration/supplyChain.e2e.js'],
  testTimeout: 300000,
  maxWorkers: 1,
  forceExit: true,
  verbose: true,
};
