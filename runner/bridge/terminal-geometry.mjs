/** Latest authenticated viewport survives a not-yet-started PTY and reconnect.
 * One tmux client and its existing session; no restart, synthetic keypress or
 * user/provider process replacement. Reject malformed dimensions.
 */
export function validTerminalGeometry(cols, rows) {
  return Number.isInteger(cols) && Number.isInteger(rows) && cols >= 10 && cols <= 400 && rows >= 4 && rows <= 200;
}

export function createTerminalGeometry({
  cols = 100, rows = 30, session = 'agenthub', workdir, getPty, runTmux,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), report = () => {},
  onProjectShellReady = () => {},
}) {
  if (!validTerminalGeometry(cols, rows) || !/^[a-zA-Z0-9_-]{1,32}$/.test(session)) throw new Error('invalid terminal configuration');
  let desired = { cols, rows };
  let revision = 0;
  let applied = -1;
  let worker = null;
  let configuredPty = null;
  const target = session + ':';

  const flush = async () => {
    while (getPty() && applied !== revision) {
      const version = revision, pty = getPty(), size = desired;
      // The client PTY controls tty size and SIGWINCH; manual window-size
      // prevents tmux from shrinking the actual application pane to an old or
      // smaller attached client. Disable status bar to expose every row.
      try { pty.resize(size.cols, size.rows); } catch { return; }
      let success = false;
      for (let n = 0; n < 8; n++) {
        if (getPty() !== pty || version !== revision) break;
        try {
          if (configuredPty !== pty && typeof workdir === 'string' && workdir.startsWith('/') && !/[\0\r\n]/.test(workdir)) {
            // The managed runner owns one tmux server. Explicit standard
            // prefix shortcuts start a separate clean project shell window;
            // switching windows never restarts the provider process.
            const configured=await runTmux([
              'set-option','-t',session,'prefix','C-b',
              ';','set-option','-t',session,'default-command','bash --login',
              ';','bind-key','-T','prefix','c','new-window','-c',workdir,
              ';','bind-key','-T','prefix','p','previous-window',
            ]);
            if (!configured?.ok) throw Error('tmux shell bindings not ready');
            if (getPty() !== pty) break;
            configuredPty=pty;
            // Capability means the actual managed tmux accepted the bindings,
            // not merely that a runner or provider process was launched.
            try { onProjectShellReady(); } catch { /* transport reconnect */ }
          }
          const listed=await runTmux(['list-windows','-t',session,'-F','#{window_id}']);
          const ids=(listed?.out||'').trim().split(/\s+/).filter(x=>/^@[0-9]+$/.test(x));
          // Resize all existing windows in our tmux session, including an
          // inactive project shell or agent window, before they are switched.
          const args=['set-option','-t',session,'status','off'];
          for(const window of ids.length?ids:[target]) {
            args.push(';','set-option','-w','-t',window,'window-size','manual',
              ';','resize-window','-t',window,'-x',String(size.cols),'-y',String(size.rows));
          }
          const r=await runTmux(args);
          if(r?.ok){ success=true;break; }
        } catch { /* tmux may not have registered the session yet */ }
        await sleep(100 * (n + 1));
      }
      if (version !== revision || getPty() !== pty) continue;
      if (!success) { report('terminal pane resize pending; tmux unavailable'); return; }
      applied = version;
      report('terminal pane resized to ' + size.cols + 'x' + size.rows);
    }
  };
  function apply() {
    if (!getPty()) return Promise.resolve();
    if (!worker) worker = flush().finally(() => { worker = null; });
    return worker;
  }
  return {
    size: () => ({ ...desired }),
    update(c, r) {
      if (!validTerminalGeometry(c, r)) return Promise.resolve(false);
      if (c !== desired.cols || r !== desired.rows) {
        desired = { cols: c, rows: r };
        revision++;
      }
      return apply().then(() => true);
    },
    // On a newly attached tmux PTY (including reconnect) apply identical
    // dimensions again, without creating or terminating its session.
    attached() { configuredPty = null; revision++; return apply(); },
  };
}
