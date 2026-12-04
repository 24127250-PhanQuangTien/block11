import WebSocket from 'ws';

async function runHostileTests() {
  console.log('Starting hostile WebSocket tests...');
  const ws = new WebSocket('ws://localhost:4000/ws');

  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });

  // Test 1: Send without joining room
  ws.send(JSON.stringify({
    type: 'message:send',
    clientMessageId: '1234567890abcdef',
    roomId: 1,
    content: 'Unjoined message'
  }));

  const errResponse = await new Promise((resolve) => {
    ws.on('message', (data) => {
      try {
        const p = JSON.parse(data.toString());
        if (p.code === 'NOT_IN_ROOM') resolve(p);
      } catch (e) {}
    });
  });

  if (errResponse.code === 'NOT_IN_ROOM') {
    console.log('PASS: NOT_IN_ROOM error received correctly.');
  } else {
    console.error('FAIL: Expected NOT_IN_ROOM, got', errResponse);
    process.exit(1);
  }

  ws.close();
  console.log('Hostile tests completed successfully.');
}

runHostileTests().catch((err) => {
  console.error('Hostile test error:', err);
  process.exit(1);
});

