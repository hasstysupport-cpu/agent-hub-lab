import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerminalGeometry, validTerminalGeometry } from '../runner/bridge/terminal-geometry.mjs';
import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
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

// Real tmux client on a native controlling PTY. JSON messages travel over a
// separate pipe so terminal escape bytes cannot interfere with test control.
const NATIVE_TMUX_CLIENT = String.raw`
import os,pty,fcntl,termios,struct,select,sys,json,signal,time
binary,socket,cols,rows=sys.argv[1:5]
pid,master=pty.fork()
if pid==0:
    os.execve(binary,[binary,'-S',socket,'attach-session','-t','agenthub'],os.environ)
def resize(c,r):
    fcntl.ioctl(master,termios.TIOCSWINSZ,struct.pack('HHHH',r,c,0,0))
resize(int(cols),int(rows))
print('{"ok":true}',flush=True)
try:
    while True:
        rr,_,_=select.select([master,sys.stdin],[],[],.5)
        if master in rr:
            try:
                if not os.read(master,65536): break
            except OSError: break
        if sys.stdin in rr:
            line=sys.stdin.readline()
            if not line: break
            cmd=json.loads(line)
            if cmd['op']=='resize': resize(cmd['cols'],cmd['rows'])
            elif cmd['op']=='input': os.write(master,cmd['text'].encode())
            elif cmd['op']=='stop': break
            else: raise ValueError('unknown command')
            print('{"ok":true}',flush=True)
finally:
    # Kill the attached client only. The detached server and original shell
    # remain, as in an abruptly lost transport.
    try: os.kill(pid,signal.SIGHUP)
    except ProcessLookupError: pass
    for _ in range(20):
        r=os.waitpid(pid,os.WNOHANG)
        if r[0]: break
        time.sleep(.05)
    else:
        try: os.kill(pid,signal.SIGKILL)
        except ProcessLookupError: pass
        os.waitpid(pid,0)
    os.close(master)
`;

async function createNativeTmuxClient(binary, socket, env, cols, rows) {
  const proc=spawn('/usr/bin/python3',['-I','-c',NATIVE_TMUX_CLIENT,binary,socket,String(cols),String(rows)],{env,stdio:['pipe','pipe','pipe']});
  let stderr='';
  const lines=createInterface({input:proc.stdout});
  proc.stderr.on('data',chunk=>{stderr+=String(chunk);});
  let waiting;
  function nextReply(){
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{ waiting=null; reject(Error('PTY controller response timeout: '+stderr)); },3000);
      waiting={
        resolve(value){clearTimeout(timeout); waiting=null;resolve(value);},
        reject(error){clearTimeout(timeout);waiting=null;reject(error);},
      };
    });
  }
  lines.on('line',line=>{
    try {const d=JSON.parse(line);if(d.ok)waiting?.resolve(d);else waiting?.reject(Error(line));}
    catch(e){waiting?.reject(e);}
  });
  proc.on('error',error=>waiting?.reject(error));
  proc.on('exit',code=>waiting?.reject(Error('PTY controller exited '+code+': '+stderr)));
  await nextReply();
  function send(command){
    const reply=nextReply();
    proc.stdin.write(JSON.stringify(command)+'\n');
    return reply;
  }
  let completion=Promise.resolve();
  return {
    resize(c,r){completion=completion.then(()=>send({op:'resize',cols:c,rows:r}));},
    ready(){return completion},
    async input(text){await completion;await send({op:'input',text});},
    async stop(){
      if(proc.exitCode!==null)return;
      await completion.catch(()=>{});
      const stopped=new Promise(resolve=>proc.once('exit',resolve));
      proc.stdin.end(JSON.stringify({op:'stop'})+'\n');
      let timer;
      try{await Promise.race([stopped,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PTY controller stop timeout')),3000);})]);}
      finally{clearTimeout(timer);if(proc.exitCode===null)proc.kill('SIGKILL');lines.close();}
    }
  };
}

async function until(label,probe,accept,timeout=5000){
  const deadline=Date.now()+timeout;let observed;
  do {
    observed=await probe();
    if(accept(observed))return observed;
    await new Promise(r=>setTimeout(r,100));
  } while(Date.now()<deadline);
  throw Error(label+' timed out, last observation: '+JSON.stringify(observed));
}

test('real tmux: attached native PTY, tall/keyboard/rotation tty size, process and project shell survive reattach',{skip:!TMUX,timeout:45000},async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'agenthub-pty-qa-'));
  const socket=path.join(root,'socket');
  const env={HOME:root,PATH:'/usr/bin:/bin',TERM:'xterm-256color',SHELL:'/bin/bash',PS1:'$ '};
  const tmux=async args=>(await exec(TMUX,['-S',socket,...args],{env,timeout:4000})).stdout.trim();
  let pty=null;
  t.after(async()=>{try{await pty?.stop();}catch{} try{await tmux(['kill-server']);}catch{} /* tmux exits asynchronously and bash can finish history on SIGHUP. Retry only temp-directory cleanup, never a geometry assertion. */ await fs.rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100})});
  await tmux(['-f','/dev/null','new-session','-d','-s','agenthub','-x','100','-y','30','bash','--noprofile','--norc']);
  const initial=await tmux(['display-message','-p','-t','agenthub:','#{pane_pid}']);
  pty=await createNativeTmuxClient(TMUX,socket,env,100,30);
  await until('attached client',()=>tmux(['list-clients','-t','agenthub','-F','#{client_width} #{client_height}']),x=>x==='100 30');
  const state=createTerminalGeometry({workdir:root,getPty:()=>pty,runTmux:async args=>{
    try{await pty?.ready();const out=await tmux(args);return {ok:true,out}}catch(e){throw Error(e.stderr||e.message)}
  }});
  const geometry=()=>tmux(['display-message','-p','-t','agenthub:','#{pane_width} #{pane_height} #{pane_pid}']);
  const ttySize=async()=>{
    const tty=await tmux(['display-message','-p','-t','agenthub:','#{pane_tty}']);
    return (await exec('/usr/bin/python3',['-I','-c',String.raw`
import os,sys,fcntl,termios,struct
fd=os.open(sys.argv[1],os.O_RDONLY|os.O_NOCTTY|os.O_NONBLOCK)
try:
    r,c,_,_=struct.unpack('HHHH',fcntl.ioctl(fd,termios.TIOCGWINSZ,b'\0'*8))
    print(f'{r} {c}')
finally: os.close(fd)
`,tty],{timeout:4000})).stdout.trim();
  };
  const capture=()=>tmux(['capture-pane','-p','-t','agenthub:']);
  async function assertSize(cols,rows,marker){
    await until('pane report',geometry,x=>x===cols+' '+rows+' '+initial);
    // tmux applies a resize asynchronously; the pane display alone cannot
    // prove SIGWINCH or actual TTY size. Poll the kernel size before typing.
    await until('pane actual kernel tty',ttySize,x=>x===rows+' '+cols);
    await until('client native tty',()=>tmux(['list-clients','-t','agenthub','-F','#{client_width} #{client_height}']),x=>x===cols+' '+rows);
    // A distinct marker combines observed shell state + *new* stty command.
    // The input line cannot match because the substitutions are literal there.
    await pty.input('printf "'+marker+':%s:%s\\n" "$(stty size)" "$GEOMETRY_TEST"\r');
    await until('fresh shell stty output',capture,x=>x.includes(marker+':'+rows+' '+cols+':kept'));
  }
  await pty.input('export GEOMETRY_TEST=kept\r');
  await state.update(45,64);await assertSize(45,64,'GEOM-A');
  await state.update(45,31);await assertSize(45,31,'GEOM-B');
  await pty.stop();pty=null;
  await until('detached client',()=>tmux(['list-clients','-t','agenthub']),x=>x==='');
  await state.update(100,43);
  assert.equal(await geometry(),'45 31 '+initial);
  pty=await createNativeTmuxClient(TMUX,socket,env,45,31);
  await until('reattached client',()=>tmux(['list-clients','-t','agenthub','-F','#{client_width} #{client_height}']),x=>x==='45 31');
  await state.attached();await assertSize(100,43,'GEOM-C');
  assert.equal(await tmux(['show-option','-v','-t','agenthub','prefix']),'C-b');
  assert.match(await tmux(['list-keys','-T','prefix','c']),/new-window -c/);
  await pty.input('\x02c');
  await until('new shell window',geometry,x=>/^\d+ \d+ \d+$/.test(x) && !x.endsWith(' '+initial));
  await pty.input('printf "SHELL-CWD:%s\\n" "$PWD"\r');
  await until('workspace cwd',capture,x=>x.includes('SHELL-CWD:'+root));
  await pty.input('\x02p');
  await until('original agent window',geometry,x=>x==='100 43 '+initial);
  await assertSize(100,43,'GEOM-D');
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
