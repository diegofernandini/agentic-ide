import { describe, expect, it } from 'vitest'
import { listShellProfiles, parseWslList } from './shells'

const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files' }

describe('shell profiles', () => {
  it('lists only the shells that are installed on Windows', () => {
    const installed = new Set([
      'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      'C:\\Program Files\\Git\\bin\\bash.exe',
      'C:\\Windows\\System32\\wsl.exe',
    ])
    const profiles = listShellProfiles({ platform: 'win32', env, exists: f => installed.has(f), wslDistros: ['Ubuntu'] })
    expect(profiles.map(p => p.label)).toEqual(['PowerShell', 'Git Bash', 'Ubuntu (WSL)'])
    expect(profiles[2].args).toEqual(['-d', 'Ubuntu'])
  })

  it('reads /etc/shells elsewhere, without duplicates', () => {
    const profiles = listShellProfiles({
      platform: 'linux', env: {}, exists: () => true,
      etcShells: '# comment\n/bin/bash\n/usr/bin/bash\n/usr/bin/zsh\n/usr/sbin/nologin\n',
    })
    expect(profiles.map(p => p.id)).toEqual(['bash', 'zsh'])
  })

  it('parses the UTF-16 distribution list and skips Docker', () => {
    const output = Buffer.from('\ufeffUbuntu\r\ndocker-desktop\r\n\r\n', 'utf16le')
    expect(parseWslList(output)).toEqual(['Ubuntu'])
  })
})
