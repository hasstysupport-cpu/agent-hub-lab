"""Actual bundled app runner adapter tests. No credentials, provider selection,
auth input, paid requests, external project access, or raw native logs retained."""
import base64, fcntl, json, os, pathlib, pty, re, select, shutil, signal, struct, subprocess, sys, tempfile, termios, time
mode=sys.argv[1]
markers={
 'amp': ('would you like to log in to amp', 'no api key found'),
 'cursor': ('waiting for login', 'continue signed out'),
 'goose': ('share anonymous usage data', 'welcome to goose'),
 'junie': ('share anonymous statistics',),
}
if mode not in markers: raise SystemExit('Unsupported adapter fixture')
src=pathlib.Path('apps/mobile/src/workflow/agent-hub-codex.workflow.ts').read_text()
yaml=json.loads(re.search(r'AGENT_HUB_CODEX_WORKFLOW_YAML = (.*);',src).group(1))
files=['agent-runtime.mjs','verified-binaries.mjs','verified-goose.mjs','verified-junie.mjs']
with tempfile.TemporaryDirectory(prefix='agenthub-actual-adapter-') as tmp:
 root=pathlib.Path(tmp);home=root/'home';home.mkdir(mode=0o700);runtime=home/'.agenthub';runtime.mkdir(mode=0o700);repo=root/'repo';repo.mkdir()
 for name in files:
  pattern=r'base64 -d > "\$HOME/\.agenthub/'+re.escape(name)+r'" <<\'AGENTHUB_B64_EOF\'\n([\s\S]*?)\n\s*AGENTHUB_B64_EOF'
  match=re.search(pattern,yaml)
  if not match: raise RuntimeError('Missing bundled module: '+name)
  data=base64.b64decode(re.sub(r'\s+','',match.group(1)),validate=True)
  (runtime/name).write_bytes(data)
 env={'HOME':str(home),'PATH':os.environ['PATH'],'LANG':'C.UTF-8','LC_ALL':'C.UTF-8','TERM':'xterm-256color','USER':'runner','LOGNAME':'runner','SHELL':'/bin/bash','XDG_CONFIG_HOME':str(home/'.config'),'XDG_CACHE_HOME':str(home/'.cache'),'XDG_DATA_HOME':str(home/'.local/share')}
 node=shutil.which('node',path=env['PATH']);assert node
 subprocess.run(['git','init','-q',str(repo)],env=env,check=True)
 def command(action): return [node,str(runtime/'agent-runtime.mjs'),action,mode,'--experimental']
 for action in ['install','check']:
  result=subprocess.run(command(action),cwd=repo,env=env,timeout=360,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
  if result.returncode:
   print('ADAPTER_FAIL',mode,action,'exit',result.returncode)
   # Never emit raw terminal data or credential/auth URLs from tool output.
   raise SystemExit(1)
  print('ADAPTER_PASS',mode,action,flush=True)
 master,slave=pty.openpty()
 fcntl.ioctl(slave,termios.TIOCSWINSZ,struct.pack('HHHH',32,105,0,0))
 proc=subprocess.Popen(command('launch'),cwd=repo,env=env,stdin=slave,stdout=slave,stderr=slave,start_new_session=True)
 os.close(slave);buf=bytearray();found=False
 try:
  end=time.monotonic()+55
  while time.monotonic()<end and len(buf)<1048576:
   if select.select([master],[],[],.25)[0]:
    try: chunk=os.read(master,8192)
    except OSError: break
    if not chunk: break
    buf.extend(chunk)
    text=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]','',buf.decode('utf-8','ignore')).lower()
    if any(x in text for x in markers[mode]): found=True;break
   if proc.poll() is not None:break
 finally:
  try: os.killpg(proc.pid,signal.SIGTERM)
  except ProcessLookupError: pass
  try: proc.wait(timeout=5)
  except subprocess.TimeoutExpired:
   os.killpg(proc.pid,signal.SIGKILL);proc.wait()
  os.close(master)
 if not found: raise SystemExit('ADAPTER_FAIL '+mode+' genuine native setup/login marker absent')
 print('ADAPTER_PASS',mode,'native-provider-setup-no-input',flush=True)
