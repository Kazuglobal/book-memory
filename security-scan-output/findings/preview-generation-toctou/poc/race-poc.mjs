const N = 5;

function barrier(n) {
  let waiting = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  return {
    async wait() {
      waiting += 1;
      if (waiting === n) release();
      await gate;
    },
  };
}

async function vulnerableRun() {
  let previewGeneratedAt = null;
  let providerCalls = 0;
  let persistedWinners = 0;
  const gate = barrier(N);

  async function request() {
    if (previewGeneratedAt !== null) return;
    await gate.wait();
    providerCalls += 1;
    await Promise.resolve();
    if (previewGeneratedAt === null) {
      previewGeneratedAt = Date.now();
      persistedWinners += 1;
    }
  }

  await Promise.all(Array.from({ length: N }, request));
  return { providerCalls, persistedWinners };
}

async function fixedRun() {
  let previewGeneratedAt = null;
  let providerCalls = 0;
  let persistedWinners = 0;
  async function request() {
    if (previewGeneratedAt !== null) return;
    previewGeneratedAt = "lease";
    providerCalls += 1;
    persistedWinners += 1;
  }

  await Promise.all(Array.from({ length: N }, request));
  return { providerCalls, persistedWinners };
}

const vulnerable = await vulnerableRun();
const fixed = await fixedRun();
console.log("vulnerable: requests=" + N + " providerCalls=" + vulnerable.providerCalls + " persistedWinners=" + vulnerable.persistedWinners);
console.log("fixed:      requests=" + N + " providerCalls=" + fixed.providerCalls + " persistedWinners=" + fixed.persistedWinners);
