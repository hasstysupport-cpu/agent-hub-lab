import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerminalGeometry, validTerminalGeometry } from '../runner/bridge/terminal-geometry.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const exec = promisify(execFile);

test('validate bounded integer geometry without resetting valid values on bad inputs', async () => {
  for (const pair of [[0,40],[400,201],[80,3],[10.2,40],['80',30],[80,null]]) assert.equal(validTerminalGeometry(...pair),false);
  for (const pair of [[10,4],[400,200],[45,64]]) assert.equal(validTerminalGeometry(...pair),true);
  const state=createTerminalGeometry({getPty:()=>null,runTmux:()=>{throw Error('unexpected launch')}});
  assert.equal(await state.update(45,64),true);
  assert.equal(await state.update('invalid',1),false);
  assert.deepEqual(state.size(),{cols:45,rows:64});
});
test('resize before PTY is retained and applied when same shell connects', async () => {
  let pty=null;const calls=[];
  const state=createTerminalGeometry({getPty:()=>pty,runTmux:async args=>{if(args[0]!=='list-windows')calls.push(args);return {ok:true}}});
  await state.update(45,64);assert.equal(calls.length,0);
  pty={resize:(...args)=>calls.push(args)};
  await state.attached();
  assert.deepEqual(calls[0],[45,64]);
  assert.deepEqual(calls[1].slice(-4),['-x','45','-y','64']);
  await state.attached();assert.deepEqual(calls[2],[45,64]);
});
test('coalesces rapid keyboard/rotation resizes, retries unavailable tmux',async()=>{
  const seen=[];let release;
  const pty={resize:(...arr)=>seen.push(arr)};
  let num=0;
  const state=createTerminalGeometry({
    getPty:()=>pty,
    runTmux:async args=>{
      if(args[0]==='list-windows')return {ok:true};
      seen.push(args.slice(-4));
      if(num++===0) return new Promise(resolve=>{release=resolve});
      if(num===2)return {ok:false};
      return {ok:true};
    },sleep:async()=>{},
  });
  const a=state.update(50,70);
  await new Promise(r=>setImmediate(r));
  const b=state.update(50,32);
  const c=state.update(100,45);
  await new Promise(r=>setImmediate(r));
  release({ok:true});
  await Promise.all([a,b,c]);
  assert.deepEqual(state.size(),{cols:100,rows:45});
  assert.deepEqual(seen,[[50,70],['-x','50','-y','70'],[100,45],['-x','100','-y','45'],['-x','100','-y','45']]);
});

const TMUX=process.env.AGENTHUB_TEST_TMUX;
test('real tmux: tall viewport and keyboard dim change preserve pane PID and typed shell state after reconnect',{skip:!TMUX},async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'agenthub-pty-qa-'));
  const socket=path.join(root,'socket');
  const tmux=async args=>(await exec(TMUX,['-S',socket,...args],{env:{HOME:root,PATH:'/usr/bin:/bin',TERM:'xterm-256color'},timeout:4000})).stdout.trim();
  t.after(async()=>{try {await tmux(['kill-server']);}catch{} await fs.rm(root,{recursive:true,force:true})});
  await tmux(['-f','/dev/null','new-session','-d','-s','agenthub','-x','100','-y','30','bash','--noprofile','--norc']);
  const initial=await tmux(['display-message','-p','-t','agenthub:','#{pane_pid}']);
  // Actual tmux server and actual application PTY. The local bridge client
  // resize callback is captured separately; no dependency on node-pty.
  let pty={resize:()=>{}};
  const state=createTerminalGeometry({workdir:root,getPty:()=>pty,runTmux:async args=>{try{const out=await tmux(args);return {ok:true,out}}catch(e){throw Error(e.stderr)}}});
  const geometry=()=>tmux(['display-message','-p','-t','agenthub:','#{pane_width} #{pane_height} #{pane_pid}']);
  await state.update(45,64);assert.equal(await geometry(),'45 64 '+initial);
  await tmux(['send-keys','-t','agenthub:','export GEOMETRY_TEST=kept; stty size; echo MARKER-ALIVE','Enter']);
  await new Promise(r=>setTimeout(r,300));
  let pane=await tmux(['capture-pane','-p','-t','agenthub:']);
  assert.match(pane,/64 45/);assert.match(pane,/MARKER-ALIVE/);
  await state.update(45,31); assert.equal(await geometry(),'45 31 '+initial);
  pty=null;await state.update(100,43);assert.equal(await geometry(),'45 31 '+initial);
  pty={resize:()=>{}};await state.attached();assert.equal(await geometry(),'100 43 '+initial);
  await tmux(['send-keys','-t','agenthub:','echo "$GEOMETRY_TEST"; stty size','Enter']);
  await new Promise(r=>setTimeout(r,300));pane=await tmux(['capture-pane','-p','-t','agenthub:']);
  assert.match(pane,/kept/);assert.match(pane,/43 100/);
  assert.equal(await tmux(['show-option','-v','-t','agenthub','prefix']),'C-b');
  assert.match(await tmux(['list-keys','-T','prefix','c']),/new-window -c/);
  await tmux(['new-window','-t','agenthub','-c',root]);
  await tmux(['send-keys','-t','agenthub:','pwd','Enter']);
  await new Promise(r=>setTimeout(r,300));
  assert.match(await tmux(['capture-pane','-p','-t','agenthub:']),new RegExp(root));
  await tmux(['previous-window','-t','agenthub']);
  assert.equal(await geometry(),'100 43 '+initial);
});

// Actual native kernel PTY dimensions (independent of tmux), so the sandbox
// can validate the size/keyboard transition even where UNIX sockets are blocked.
test('native PTY ioctl reports tall and keyboard geometry, same shell state',async()=>{
  const {stdout}=await exec('/usr/bin/python3',['-I','-c',String.raw`
import os,pty,fcntl,termios,struct,subprocess,select,time,signal
master,slave=pty.openpty()
def setsize(cols,rows):
    fcntl.ioctl(master,termios.TIOCSWINSZ,struct.pack('HHHH',rows,cols,0,0))
setsize(45,64)
proc=subprocess.Popen(['/bin/bash','--noprofile','--norc'],stdin=slave,stdout=slave,stderr=slave,start_new_session=True,env={'HOME':'/tmp','PATH':'/usr/bin:/bin','TERM':'xterm-256color','PS1':'$ '})
os.close(slave)
def command(cmd,marker):
    os.write(master,cmd.encode()+b'\n')
    deadline=time.monotonic()+3
    result=b''
    while time.monotonic()<deadline:
        if not select.select([master],[],[],.1)[0]: continue
        try: result+=os.read(master,4096)
        except OSError: break
        if marker in result: return result
    raise ValueError('PTY marker absent')
try:
    a=command('export GEOM=alive; stty size; printf "START-%s\\n" "$GEOM"',b'START-alive')
    assert b'64 45' in a, a
    setsize(45,31)
    b=command('stty size; printf "MID-%s\\n" "$GEOM"',b'MID-alive')
    assert b'31 45' in b,b
    setsize(100,43)
    c=command('stty size; printf "END-%s\\n" "$GEOM"',b'END-alive')
    assert b'43 100' in c,c
    print('64x45 -> 31x45 -> 43x100; same process shell state')
finally:
    if proc.poll() is None:
        os.killpg(proc.pid,signal.SIGTERM)
        try: proc.wait(2)
        except subprocess.TimeoutExpired: os.killpg(proc.pid,signal.SIGKILL)
    os.close(master)
`],{timeout:12000});
  assert.match(stdout,/same process shell state/);
});

test('project shell capability only after actual tmux binding success, reannounces on reattach',async()=>{
  let pty={resize:()=>{}},ready=0,attempts=0,allowed=false;
  const state=createTerminalGeometry({
    workdir:'/workspace/project',getPty:()=>pty,sleep:async()=>{},
    runTmux:async args=>{
      if(args.includes('bind-key')) {
        attempts++;assert.ok(args.includes('/workspace/project'));
        return {ok:allowed};
      }
      return {ok:true,out:'@0'};
    },
    onProjectShellReady:()=>ready++,
  });
  await state.attached();assert.equal(ready,0);assert.equal(attempts,8);
  allowed=true;await state.update(45,64);assert.equal(ready,1);
  await state.update(45,31);assert.equal(ready,1); // ordinary resize no duplicate announcement
  await state.attached();assert.equal(ready,2); // same process WS reattach, actual binding revalidated
  pty=null;await state.attached();assert.equal(ready,2); // no PTY, no claim
});

test('capability is not emitted when PTY died during binding command',async()=>{
  let pty={resize:()=>{}},ready=0;
  const state=createTerminalGeometry({
    workdir:'/workspace/project',getPty:()=>pty,sleep:async()=>{},
    runTmux:async args=>{if(args.includes('bind-key'))pty=null;return{ok:true}},
    onProjectShellReady:()=>ready++,
  });
  await state.attached();assert.equal(ready,0);
});
