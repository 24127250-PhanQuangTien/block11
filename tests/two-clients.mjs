import WebSocket from 'ws';

async function runTwoClientsTest() {
  console.log('Starting two-clients test...');
  const clientA = new WebSocket('ws://localhost:4000/ws');
  const clientB = new WebSocket('ws://localhost:4000/ws');

  let bReceived = false;

  clientB.on('message', (data) => {
    try {
      const p = JSON.parse(data.toString());
      console.log('Client B received:', p);
      if (p.type === 'message:new') {
        bReceived = true;
      }
    } catch (e) {
      console.error('Client B parse error:', e);
    }
  });

  await Promise.all([
    new Promise(res => clientA.on('open', res)),
    new Promise(res => clientB.on('open', res)),
  ]);

  clientA.send(JSON.stringify({ type: 'join', roomId: 1, displayName: 'Alice' }));
  clientB.send(JSON.stringify({ type: 'join', roomId: 1, displayName: 'Bob' }));

  await new Promise(res => setTimeout(res, 500));

  const clientMessageId = 'test-client-msg-id-12345';

  clientA.send(JSON.stringify({
    type: 'message:send',
    clientMessageId,
    roomId: 1,
    content: 'Hello from two-clients test'
  }));

  await new Promise(res => setTimeout(res, 1000));

  clientA.close();
  clientB.close();

  if (bReceived) {
    console.log('PASS: Client B received message from Client A instantly.');
  } else {
    console.error('FAIL: Client B did not receive message from Client A.');
    process.exit(1);
  }
}

runTwoClientsTest().catch(err => {
  console.error('Two clients test error:', err);
  process.exit(1);
});

