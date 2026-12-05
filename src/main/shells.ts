import { posix, win32 } from 'path'

export interface ShellProfile {
  id: string
  label: string
  path: string
  args: string[]
}

interface Probe {
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  exists: (file: string) => boolean
  /** Names of installed WSL distributions (Windows only). */
  wslDistros?: string[]
  /** Contents of /etc/shells (macOS and Linux). */
  etcShells?: string
}

/** `wsl.exe -l -q` prints UTF-16; Docker's internal distributions are not terminals to offer. */
export function parseWslList(output: Buffer): string[] {
  return output.toString('utf16le').split(/\r?\n/)
    .map(line => line.replace(/[\u0000\ufeff]/g, '').trim())
    .filter(name => name && !name.startsWith('docker-desktop'))
}

/** The shells installed on this machine. */
export function listShellProfiles({ platform, env, exists, wslDistros = [], etcShells = '' }: Probe): ShellProfile[] {
  if (platform !== 'win32') {
    const seen = new Set<string>()
    return etcShells.split('\n')
      .map(line => line.trim())
      .filter(line => line.startsWith('/') && exists(line))
      .flatMap(path => {
        const name = posix.basename(path)
        if (seen.has(name) || ['nologin', 'false', 'git-shell'].includes(name)) return []
        seen.add(name)
        return [{ id: name, label: name, path, args: [] }]
      })
  }

  const root = env.SystemRoot || 'C:\\Windows'
  const programs = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && win32.join(env.LOCALAPPDATA, 'Programs')]
    .filter((dir): dir is string => !!dir)
  const find = (...candidates: string[]) => candidates.find(exists)
  const profiles: ShellProfile[] = []
  const add = (id: string, label: string, path: string | undefined, args: string[] = []) => {
    if (path) profiles.push({ id, label, path, args })
  }

  add('powershell', 'PowerShell', find(win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')))
  add('pwsh', 'PowerShell 7', find(...programs.map(dir => win32.join(dir, 'PowerShell', '7', 'pwsh.exe'))))
  add('git-bash', 'Git Bash', find(...programs.map(dir => win32.join(dir, 'Git', 'bin', 'bash.exe'))), ['--login', '-i'])
  add('cmd', 'Command Prompt', find(win32.join(root, 'System32', 'cmd.exe')))
  const wsl = find(win32.join(root, 'System32', 'wsl.exe'))
  for (const name of wslDistros) add(`wsl:${name}`, `${name} (WSL)`, wsl, ['-d', name])

  return profiles
}
