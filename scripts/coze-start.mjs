#!/usr/bin/env node
/**
 * 扣子编程托管启动器（npm start / npm run dev 共用）。
 *
 * 职责：
 *  1. 补齐云端默认环境变量：NODE_ENV=production、HOST=0.0.0.0；PORT 缺省 8790（平台注入 PORT 时以平台为准）。
 *  2. 未配置 JWT_SECRET 时生成进程级临时密钥（重启即失效，生产请在平台「生产环境变量」里固定配置）。
 *  3. build/server 尚未构建时自动执行一次构建（npm run build）。
 *  4. 若运行时依赖无法从上级 node_modules 解析（如平台用 pnpm 安装），自动在 build/server 内安装生产依赖。
 *  5. 以子进程方式启动 build/server/dist/index.js，并转发退出信号。
 */
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const serverDir = path.join(root, 'build', 'server')
const entry = path.join(serverDir, 'dist', 'index.js')

process.env.NODE_ENV ||= 'production'
process.env.HOST ||= '0.0.0.0'
process.env.PORT ||= '8790'
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex')
  console.warn('[coze-start] 未配置 JWT_SECRET，已生成临时随机密钥（实例重启后登录态会失效）。')
  console.warn('[coze-start] 正式环境请在平台「生产环境变量」中配置固定的 JWT_SECRET。')
}

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', env: process.env, shell: process.platform === 'win32' })
  if (r.status !== 0) {
    console.error(`[coze-start] 命令失败：${cmd} ${args.join(' ')}（exit ${r.status}）`)
    process.exit(r.status ?? 1)
  }
}

// 1) 没有构建产物 → 先构建
if (!fs.existsSync(entry)) {
  console.log('[coze-start] 未找到 build/server/dist/index.js，先执行构建…')
  // 预览沙箱在 NODE_ENV=production 下首次安装可能跳过 devDependencies（缺 vite 时 tsc/vite build 会报 TS2688）。
  // 构建前确认前端构建依赖可解析，缺失时显式补装开发依赖（--prod=false），避免预览冷启动构建失败。
  try {
    createRequire(path.join(root, 'apps/web/package.json')).resolve('vite')
  } catch {
    console.log('[coze-start] 缺少前端构建依赖 vite，尝试补装开发依赖（pnpm install --frozen-lockfile --prod=false）…')
    run(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['install', '--frozen-lockfile', '--prod=false'], root)
  }
  run(process.execPath, [path.join(root, 'scripts', 'build-release.mjs')], root)
}

// 2) 确认运行时依赖可解析（build/server 自身或任意上级 node_modules）
const req = createRequire(path.join(serverDir, 'package.json'))
let depsOk = true
try {
  req.resolve('fastify')
} catch {
  depsOk = false
}
if (!depsOk) {
  console.log('[coze-start] build/server 缺少可解析的运行时依赖，尝试 npm install --omit=dev …')
  run('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], serverDir)
}

// 3) 启动服务
const child = spawn(process.execPath, [entry], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
})
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try {
      child.kill(sig)
    } catch {
      /* ignore */
    }
  })
}
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 0)
})