// Bot calisirken bilgisayarin kendiliginden uyumasini engeller. Ayar degistirmez; bot kapaninca etkisi biter.
import { spawn } from 'node:child_process';

export function uyanikTut() {
  if (process.platform !== 'win32') return null;
  const c = spawn('powershell', ['-NoProfile', '-Command', `$t = Add-Type -PassThru -Name Guc -Namespace Bot -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; [Console]::Out.WriteLine($t::SetThreadExecutionState([uint32]2147483649)); [void][Console]::In.ReadLine()`], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  c.on('error', () => {});
  c.stdin.on('error', () => {});
  return c;
}
