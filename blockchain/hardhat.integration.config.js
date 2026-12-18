// Integration-test-only Hardhat config. Extends the project config and makes the
// local node mine failed transactions (status 0) instead of rejecting them at
// eth_sendRawTransaction. This lets the integration suite feed the backend a
// genuinely reverted transaction and assert it is not treated as success.
//
// Used only by tests/integration/harness.js via `hardhat node --config`.
const base = require('./hardhat.config');

module.exports = {
  ...base,
  networks: {
    ...(base.networks || {}),
    hardhat: {
      ...((base.networks && base.networks.hardhat) || {}),
      throwOnTransactionFailures: false,
    },
  },
};
