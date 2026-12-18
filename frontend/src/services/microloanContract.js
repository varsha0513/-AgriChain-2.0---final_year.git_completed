import { BrowserProvider, Contract } from 'ethers';
import artifact from '../contracts/Microloan.json';

const LOCAL_CHAIN_ID = 31337;

export const getMicroloanAddress = () =>
  process.env.REACT_APP_MICROLOAN_CONTRACT_ADDRESS || artifact.address || '';

export const isMicroloanConfigured = () => Boolean(getMicroloanAddress());

const getBrowserProvider = () => {
  if (!window.ethereum) {
    throw new Error('No browser wallet found. Install MetaMask or connect a local wallet.');
  }
  return new BrowserProvider(window.ethereum);
};

export const getMicroloanContract = async () => {
  const address = getMicroloanAddress();
  if (!address) {
    throw new Error(
      'Microloan contract is not deployed yet. Deploy it locally before using chain actions.'
    );
  }
  const provider = getBrowserProvider();
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== LOCAL_CHAIN_ID) {
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${LOCAL_CHAIN_ID.toString(16)}` }],
      });
    } catch (error) {
      throw new Error('Switch your wallet to the local Hardhat network (chain 31337).');
    }
  }
  const signer = await provider.getSigner();
  return new Contract(address, artifact.abi, signer);
};

export const acceptLoanTransaction = async (loanId) => {
  const contract = await getMicroloanContract();
  const tx = await contract.acceptLoan(loanId);
  await tx.wait();
  return tx.hash;
};

export const acceptLoanAndAuthorizeAutoRepaymentTransaction = async (loanId) => {
  const contract = await getMicroloanContract();
  const tx = await contract.acceptLoanAndAuthorizeAutoRepayment(loanId);
  await tx.wait();
  return tx.hash;
};

export const fundLoanTransaction = async (loanId, principalPaise) => {
  const contract = await getMicroloanContract();
  const tx = await contract.fundLoan(loanId, { value: window.BigInt(principalPaise) });
  await tx.wait();
  return tx.hash;
};

export const repayLoanTransaction = async (loanId, amountPaise) => {
  const contract = await getMicroloanContract();
  const tx = await contract.repayLoan(loanId, { value: window.BigInt(amountPaise) });
  await tx.wait();
  return tx.hash;
};
