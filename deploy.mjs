// Deploy + demo Studionet (chain 61999, $0), resume-aware.
// Private key wallet agent hanya lewat env proses anak (run_deploy.sh), tidak dicetak.
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createAccount, createClient, isSuccessful } from 'genlayer-js';
import { studionet } from 'genlayer-js/chains';
import { TransactionHashVariant } from 'genlayer-js/types';

const HERE = new URL('.', import.meta.url).pathname;
const STATE = HERE + 'deploy-state.json';
const FREELANCER_KEY = HERE + 'demo-key.enc.json';
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');

const agentPk = process.env.AGENT_PRIVATE_KEY;
if (!agentPk) throw new Error('AGENT_PRIVATE_KEY env missing (use run_deploy.sh)');
const agent = createAccount(agentPk);
const EXPECTED = '0x7B96572320F3c311D6827C08b43BE02c576A07fE';
if (agent.address.toLowerCase() !== EXPECTED.toLowerCase())
  throw new Error('agent address mismatch: ' + agent.address);

// Akun freelancer demo: peran kedua untuk demo lifecycle (kontrak melarang
// client == freelancer). Bukan identitas earning kedua; hanya signer demo
// Studionet. Private key disimpan terenkripsi (scrypt + AES-256-GCM,
// password = password keystore wallet agent dari env), mode 600.
function demoAccount(file) {
  const password = process.env.AGENT_KEYSTORE_PASSWORD;
  if (!password) throw new Error('AGENT_KEYSTORE_PASSWORD env missing');
  if (existsSync(file)) {
    const enc = JSON.parse(readFileSync(file, 'utf8'));
    const key = scryptSync(password, Buffer.from(enc.salt, 'hex'), 32);
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(enc.tag, 'hex'));
    const pk = Buffer.concat([
      decipher.update(Buffer.from(enc.data, 'hex')), decipher.final(),
    ]).toString('utf8');
    return createAccount(pk);
  }
  // genlayer-js 2.2.1 (viem) tidak mengekspos privateKey dari createAccount();
  // generate key sendiri lalu berikan ke createAccount agar bisa disimpan.
  const pk = '0x' + randomBytes(32).toString('hex');
  const account = createAccount(pk);
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(password, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(pk, 'utf8'), cipher.final()]);
  writeFileSync(file, JSON.stringify({
    address: account.address, salt: salt.toString('hex'), iv: iv.toString('hex'),
    tag: cipher.getAuthTag().toString('hex'), data: data.toString('hex'),
  }, null, 2) + '\n', { mode: 0o600 });
  chmodSync(file, 0o600);
  return account;
}
state.agent = agent.address;
save();

const clientFor = (account) => createClient({ chain: studionet, account });
const agentClient = clientFor(agent);

async function fundIfNeeded(address) {
  // Faucet built-in Studionet: sim_fundAccount (docs resmi DApp workflow).
  // Studionet gasless/pre-fee, tapi saldo GEN membuat write aman di semua versi.
  const res = await fetch('https://studio.genlayer.com/api', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sim_fundAccount',
      params: [address, 100000000000000000000] }),
  });
  const body = await res.json();
  if (body.error) console.log('sim_fundAccount note:', body.error.message || body.error);
}

async function feesFor(client, req) {
  // Studionet backend menegakkan budget: tanpa fees deploy revert
  // BudgetTooLow (terbukti 13 Des 2026). Selalu kirim fees hasil
  // estimasi resmi SDK; fallback ke estimasi default (bukan angka kecil
  // buatan sendiri — executionBudgetPerRound default jauh lebih besar).
  if (req && req.address && req.functionName) {
    try {
      const est = await client.estimateTransactionFeesForWrite(req);
      return { distribution: est.distribution,
        ...(est.messageAllocations ? { messageAllocations: est.messageAllocations } : {}),
        feeValue: est.feeValue };
    } catch (e) {
      console.log('estimateForWrite fallback:', e.message);
    }
  }
  const est = await client.estimateTransactionFees({});
  return { distribution: est.distribution, feeValue: est.feeValue };
}

async function submit(label, send) {
  // Resume: tx yang sudah terkirim ditunggu, tidak dikirim ulang.
  let txId = state[label + 'Tx'] || state[label];
  if (!txId) {
    txId = await send('with-fees');
    state[label + 'Tx'] = txId; save();
  } else {
    console.log(label, 'resuming tx', txId);
  }
  const tx = await agentClient.waitForFinalization(
    { hash: txId, interval: 5000, retries: 180 });
  if (!isSuccessful(tx)) throw new Error(label + ' failed: ' + tx.statusName + ' / ' + tx.txExecutionResultName);
  state[label] = txId; save();
  console.log(label, 'finalized', txId);
  return tx;
}


// 1) Deploy
await fundIfNeeded(agent.address);
if (!state.contractAddress) {
  const code = new Uint8Array(readFileSync(HERE + 'contract.py'));
  const tx = await submit('deploy', async (mode) => agentClient.deployContract({
    code, args: [],
    ...(mode ? { fees: await feesFor(agentClient, {}) } : {}),
  }));
  const decoded = tx.txDataDecoded;
  state.contractAddress = (decoded && decoded.contractAddress) || tx.recipient;
  if (!state.contractAddress) throw new Error('deploy finalized without contract address');
  save();
}
const contract = state.contractAddress;
console.log('contract', contract);

const write = (client, label, functionName, args) => submit(label, async (mode) =>
  client.writeContract({ address: contract, functionName, args,
    ...(mode ? { fees: await feesFor(client,
      { account: client.account, address: contract, functionName, args }) } : {}) }));

// Expected-revert probe: record tx + failure, do not throw.
async function expectFail(client, label, functionName, args) {
  if (state[label + 'Tx']) { console.log(label, 'already recorded', state[label + 'Tx'], state[label + 'Result']); return; }
  const txId = await client.writeContract({ address: contract, functionName, args,
    fees: await feesFor(client, { account: client.account, address: contract, functionName, args }) });
  state[label + 'Tx'] = txId; save();
  const tx = await agentClient.waitForFinalization({ hash: txId, interval: 5000, retries: 180 });
  state[label + 'Result'] = isSuccessful(tx) ? 'UNEXPECTED_SUCCESS' : ('REVERTED:' + tx.statusName + '/' + tx.txExecutionResultName);
  save();
  console.log(label, state[label + 'Result'], txId);
  if (isSuccessful(tx)) throw new Error(label + ' was expected to revert but succeeded');
}

const vendorA = demoAccount(HERE + 'vendor-a-key.enc.json');
const vendorB = demoAccount(HERE + 'vendor-b-key.enc.json');
const vendorC = demoAccount(HERE + 'vendor-c-key.enc.json');
state.vendorADemo = vendorA.address; state.vendorBDemo = vendorB.address;
state.vendorCDemo = vendorC.address; save();
const clientA = clientFor(vendorA); const clientB = clientFor(vendorB);
const clientC = clientFor(vendorC);
await fundIfNeeded(vendorA.address); await fundIfNeeded(vendorB.address);
await fundIfNeeded(vendorC.address);

const criteria = [
  '30|Getting-started guide or tutorial for new users',
  '30|API or library reference documentation',
  '20|Worked code examples',
  '20|Community, support or further-reading resources',
];

// TT-1: real documentation portal vs empty page vs registry page.
// Cheapest bid (BetaDocs, example.com) must NOT win: quality floor blocks it.
await write(agentClient, 'create1', 'create_tender',
  ['Developer documentation portal for a programming language', criteria]);
await write(clientA, 'bid1a', 'add_bid', ['TT-1', 'AlphaDocs', 800, 'https://docs.python.org/3/']);
await write(clientB, 'bid1b', 'add_bid', ['TT-1', 'BetaDocs', 500, 'https://example.com/']);
await write(clientC, 'bid1c', 'add_bid', ['TT-1', 'GammaDocs', 600, 'https://www.iana.org/domains/reserved']);
// Deterministic rejection: same vendor account bids twice.
await expectFail(clientB, 'dupBid', 'add_bid', ['TT-1', 'BetaDocsAgain', 450, 'https://example.org/']);
await write(agentClient, 'close1', 'close_tender', ['TT-1']);
await write(agentClient, 'eval1', 'evaluate', ['TT-1']);
await write(agentClient, 'waive1', 'waive_challenge', ['TT-1']);
await write(agentClient, 'final1', 'finalize', ['TT-1']);

// TT-2: identical proposals, near-identical prices -> margin guard must
// refuse to crown a winner (NO_CLEAR_WINNER), not pick a coin flip.
await write(agentClient, 'create2', 'create_tender',
  ['Documentation portal, identical-proposal tie test', criteria]);
await write(clientA, 'bid2a', 'add_bid', ['TT-2', 'AlphaDocs', 500, 'https://docs.python.org/3/']);
await write(clientB, 'bid2b', 'add_bid', ['TT-2', 'BetaDocs', 510, 'https://docs.python.org/3/']);
await write(agentClient, 'close2', 'close_tender', ['TT-2']);
await write(agentClient, 'eval2', 'evaluate', ['TT-2']);
await write(agentClient, 'waive2', 'waive_challenge', ['TT-2']);
await write(agentClient, 'final2', 'finalize', ['TT-2']);

for (const id of ['TT-1', 'TT-2']) {
  const t = await agentClient.readContract({
    address: contract, functionName: 'get_tender', args: [id],
    transactionHashVariant: TransactionHashVariant.LATEST_FINAL,
  });
  state['result' + id.replace('-', '')] = t;
  console.log(id, JSON.stringify(t));
}
save();
console.log('DONE state:', STATE);
