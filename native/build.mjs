import { existsSync, mkdirSync, copyFileSync, writeFileSync, readdirSync, rmSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

if (process.platform !== 'darwin') throw new Error('Only macOS is supported.')
const directory = dirname(fileURLToPath(import.meta.url))
const harness = [
  '/Applications/DeepSeek Harness.app',
  join(homedir(), 'Applications/DeepSeek Harness.app'),
].find(path => existsSync(join(path, 'Contents/Resources/icon.icns')))
if (!harness) throw new Error('DeepSeek Harness.app or its original icon.icns was not found.')
const app = join(directory, 'DeepSeek Harness Notify.app')
const staging = join(directory, '.building-DeepSeek Harness Notify.app')
const contents = join(staging, 'Contents')
const executable = join(contents, 'MacOS/notify')
const resources = join(contents, 'Resources')
rmSync(staging, { recursive: true, force: true })
try {
  mkdirSync(join(contents, 'MacOS'), { recursive: true })
  mkdirSync(resources, { recursive: true })
  writeFileSync(join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.local.dsh.macos-task-notify</string>
<key>CFBundleName</key><string>DeepSeek Harness 通知</string>
<key>CFBundleDisplayName</key><string>DeepSeek Harness 通知</string>
<key>CFBundleExecutable</key><string>notify</string>
<key>CFBundleIconFile</key><string>icon.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.3.0</string>
<key>CFBundleVersion</key><string>3</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
`)
  copyFileSync(join(harness, 'Contents/Resources/icon.icns'), join(resources, 'icon.icns'))
  for (const sound of readdirSync('/System/Library/Sounds').filter(x => x.endsWith('.aiff'))) {
    copyFileSync(join('/System/Library/Sounds', sound), join(resources, sound))
  }
  execFileSync('/usr/bin/swiftc', ['-O', '-o', executable, join(directory, 'notify.swift')], { stdio: 'inherit' })
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', staging], { stdio: 'inherit' })
  execFileSync(executable, ['--verify'], { stdio: 'inherit' })
  rmSync(app, { recursive: true, force: true })
  renameSync(staging, app)
  console.log('Built local notification helper using the installed DSH icon.')
} catch (error) {
  rmSync(staging, { recursive: true, force: true })
  throw error
}
