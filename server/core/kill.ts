// Stop a child process and everything it started.
//
// On Windows `child.kill()` ends only the process itself; a scanner's browser
// or an agent's tool subprocess would keep running. taskkill /T takes the tree.
import { spawn, type ChildProcess } from 'node:child_process';

export function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    try {
      const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => child.kill());
      return;
    } catch {
      /* fall through to a plain kill */
    }
  }
  child.kill('SIGTERM');
  setTimeout(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
  }, 4000).unref?.();
}
