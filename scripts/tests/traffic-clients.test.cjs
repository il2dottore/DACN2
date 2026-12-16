const {test}=require('node:test');
const assert=require('node:assert/strict');
const net=require('node:net');
const {once}=require('node:events');
const {sourceProxy}=require('../lib/traffic-clients.cjs');
test('restricted tunnel preserves source IP and bytes; external destinations are refused',async()=>{
  const target=net.createServer(socket=>{assert.equal(socket.remoteAddress,'127.0.0.12');socket.pipe(socket);});
  target.listen(0,'127.0.0.1');await once(target,'listening');
  const proxy=await sourceProxy('127.0.0.12',target.address().port);
  const port=Number(new URL(proxy.url).port);
  try {
    const socket=net.connect(port,'127.0.0.1');await once(socket,'connect');
    socket.write(`CONNECT 127.0.0.1:${target.address().port} HTTP/1.1\r\nHost: local\r\n\r\n`);
    const [header]=await once(socket,'data');assert.match(header.toString(),/200 Connection/);
    socket.write('TLS bytes remain unchanged');
    const [body]=await once(socket,'data');assert.equal(body.toString(),'TLS bytes remain unchanged');socket.destroy();
    const denied=net.connect(port,'127.0.0.1');await once(denied,'connect');
    denied.write('CONNECT example.com:443 HTTP/1.1\r\nHost: external\r\n\r\n');
    const [failure]=await once(denied,'data');assert.match(failure.toString(),/403/);denied.destroy();
  } finally {await proxy.close();await new Promise(resolve=>target.close(resolve));}
});
test('a refused tunnel reset by the browser does not crash the running capture',async()=>{
  const proxy=await sourceProxy('127.0.0.13',1),port=Number(new URL(proxy.url).port);
  try {
    for(let i=0;i<5;i++) {
      const socket=net.connect(port,'127.0.0.1');await once(socket,'connect');socket.on('error',()=>{});
      socket.write('CONNECT example.com:443 HTTP/1.1\r\nHost: external\r\n\r\n');
      await once(socket,'data');socket.resetAndDestroy();
      await new Promise(resolve=>setTimeout(resolve,20));
    }
  } finally {await proxy.close();}
});
test('LAN mode only leaves from an address of the lab prefix and only towards the LAN Gateway',async()=>{
  // 127.0.0.x stands in for the lab LAN so the test needs no alias addresses.
  const lan={host:'127.0.0.1',prefix:'127.0.0.'};
  const target=net.createServer(socket=>{assert.equal(socket.remoteAddress,'127.0.0.31');socket.pipe(socket);});
  target.listen(0,'127.0.0.1');await once(target,'listening');
  await assert.rejects(sourceProxy('127.0.0.1',target.address().port,lan),/Lab LAN source alias/);
  await assert.rejects(sourceProxy('10.0.0.31',target.address().port,lan),/Lab LAN source alias/);
  await assert.rejects(sourceProxy('127.0.1.31',target.address().port,lan),/Lab LAN source alias/);
  const proxy=await sourceProxy('127.0.0.31',target.address().port,lan),port=Number(new URL(proxy.url).port);
  try {
    const socket=net.connect(port,'127.0.0.1');await once(socket,'connect');
    socket.write(`CONNECT 127.0.0.1:${target.address().port} HTTP/1.1\r\nHost: x\r\n\r\n`);
    assert.match((await once(socket,'data'))[0].toString(),/200 Connection/);
    socket.write('abc');assert.equal((await once(socket,'data'))[0].toString(),'abc');socket.destroy();
    const denied=net.connect(port,'127.0.0.1');await once(denied,'connect');
    denied.write(`CONNECT 192.168.1.1:${target.address().port} HTTP/1.1\r\nHost: x\r\n\r\n`);
    assert.match((await once(denied,'data'))[0].toString(),/403/);denied.destroy();
  } finally {await proxy.close();await new Promise(resolve=>target.close(resolve));}
});
