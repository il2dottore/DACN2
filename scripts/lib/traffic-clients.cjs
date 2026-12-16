'use strict';
const http=require('node:http');
const http2=require('node:http2');
const net=require('node:net');
const tls=require('node:tls');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');

// Joins an accepted CONNECT to the Gateway, leaving from localAddress.
function tunnel({client,head,localAddress,gatewayPort,gatewayHost='127.0.0.1',sockets}) {
  const upstream=net.connect({host:gatewayHost,port:gatewayPort,localAddress});
  for(const socket of [client,upstream]) {
    sockets.add(socket); socket.setTimeout(10000,()=>socket.destroy());
    socket.on('error',()=>{client.destroy();upstream.destroy();});
    socket.on('close',()=>{sockets.delete(socket);client.destroy();upstream.destroy();});
  }
  upstream.once('connect',()=>{
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if(head.length) upstream.write(head);
    client.pipe(upstream); upstream.pipe(client);
  });
}
// A restricted byte tunnel: Chrome still performs TLS directly with Gateway.
// Each tunnel binds a real loopback source address, never an identity header.
// `lan` ({host, prefix}) leaves from a real alias address of the lab LAN towards the Gateway's LAN listener.
async function sourceProxy(localAddress, gatewayPort=18444, lan) {
  const gatewayHost=lan?lan.host:'127.0.0.1';
  const allowed=lan?localAddress.startsWith(lan.prefix)&&/^\d{1,3}(\.\d{1,3}){3}$/.test(localAddress)&&localAddress!==lan.host
    :/^127\.0\.\d{1,3}\.\d{1,3}$/.test(localAddress);
  if(!allowed||Number(localAddress.split('.').pop())<2||Number(localAddress.split('.').pop())>254) throw Error(lan?'Lab LAN source alias required':'Loopback source alias required');
  const sockets=new Set();
  const server=http.createServer((req,res)=>{res.writeHead(403);res.end();});
  server.on('connect',(req,client,head)=>{
    // A refused or half-open tunnel may be reset by Chrome; that must not end the capture.
    client.on('error',()=>client.destroy());
    if(req.url!==`${gatewayHost}:${gatewayPort}`||sockets.size>=16) {client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
    tunnel({client,head,localAddress,gatewayPort,gatewayHost,sockets});
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  return {url:`http://127.0.0.1:${server.address().port}`,close:async()=>{
    for(const socket of sockets)socket.destroy();
    await new Promise(resolve=>server.close(resolve));
  }};
}
// `dial` supplies an already connected socket when the Gateway is reached through a relay.
async function nodeClient({localAddress,ca,token,dial,host='127.0.0.1'}) {
  let session;
  async function connect() {
    const socket=await dial?.();
    session=http2.connect(`https://${host}:18444`,socket
      ?{createConnection:()=>tls.connect({socket,ca,servername:'localhost',ALPNProtocols:['h2']})}
      :{ca,servername:'localhost',localAddress});
    session.on('error',()=>{});
    const timeout=setTimeout(()=>session.destroy(Error('Connect timeout')),4000);
    try {await once(session,'connect');} finally {clearTimeout(timeout);}
    session.setLocalWindowSize(16*1024*1024);
    await delay(20);
  }
  await connect();
  const send=(route,body,spoof)=>new Promise((resolve,reject)=>{
    const headers={':method':body?'POST':'GET',':path':route,origin:'http://127.0.0.1:5173',
      'x-dacn2-session':token,'user-agent':spoof?'Mozilla/5.0 Chrome/157.0.0.0 Safari/537.36':`DACN2-Node/${process.versions.node}`,
      ...(body?{'content-type':'application/json'}:{})};
    const request=session.request(headers);
    let response,size=0;
    request.setTimeout(4000,()=>request.destroy(Error('Request timeout')));
    request.on('response',h=>response=h);
    request.on('data',chunk=>{size+=chunk.length;if(size>65536)request.destroy(Error('Response limit'));});
    request.on('error',reject);
    request.on('end',()=>{
      if(!response)return reject(Error('Upstream stream ended without response headers'));
      resolve({status:response[':status'],request_id:response['x-request-id'],
        connection_id:response['x-dacn2-connection-id'],protocol:response['x-dacn2-protocol']});
    });
    request.end(body?JSON.stringify(body):undefined);
  });
  return {close:()=>session.destroy(),send:async(route,body,spoof=false)=>{
    // The Gateway closes connections idle for 30 s; a slow client simply opens a new one.
    if(session.closed||session.destroyed) await connect();
    return send(route,body,spoof);
  }};
}
module.exports={sourceProxy,nodeClient,tunnel};
