import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {io} from 'socket.io-client';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'rush-'));
const url='http://127.0.0.1:39821';
const origin='https://arena.example.org';
const send=(s,e,data)=>s.timeout(4000).emitWithAck(e,data);
const timer=setTimeout(()=>{throw Error('Test timed out')},18000);
try {
 for(let run=0;run<2;run++){
  const server=spawn(process.execPath,['server/server.js'],{env:{...process.env,PORT:'39821',PUBLIC_ORIGIN:origin,NODE_ENV:'production',DB_PATH:join(dir,'db')},stdio:'inherit'});
  const h=io(url),p=io(url);
  try{
    await Promise.all([once(h,'connect'),once(p,'connect')]);
    const {roomCode,joinUrl}=await send(h,'host:create_room',{});
    assert.equal(joinUrl,origin+'/player?room='+roomCode);
    assert.equal((await send(p,'host:add_bot',{roomCode})).success,false);
    const past=once(p,'driver:history');
    const {player,room}=await send(p,'player:join_room',{roomCode,name:'Nova',sessionId:'sample-player',paint:'#ab1234'});
    assert.equal(player.car.color,'#ab1234');
    assert(!JSON.stringify(room).includes('sample-player'));
    const [history]=await past;
    assert.equal(history.length,run);
    if(run){assert.equal(history[0].result.position,1);break;}
    const go=once(h,'race:go');
    h.emit('host:start_countdown',{roomCode});
    await go;
    const input=new Promise(resolve=>h.on('race:inputs',({inputs})=>{if(inputs[player.id]?.steer===0.5)resolve()}));
    p.emit('player:input',{steer:.5,throttle:1});
    await input;
    await new Promise(r=>setTimeout(r,520));
    const [stale]=await once(h,'race:inputs');
    assert.equal(stale.inputs[player.id].brake,1);
    const finish=once(h,'race:complete');
    h.emit('host:update_progress',{roomCode,playerId:player.id,lap:2});
    await finish;
  }finally{p.close();h.close();server.kill();await once(server,'exit');}
 }
 console.log('Online room, controls, timeout and persistent history passed');
}finally{clearTimeout(timer);rmSync(dir,{recursive:true,force:true});}
