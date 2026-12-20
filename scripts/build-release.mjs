/**
 * 一次构建产出：
 *   apps/web/dist       前端静态产物（Vite）
 *   build/server/       独立后台包（dist/ + package.json + public/）
 * 独立包只含运行时依赖，可在源码树外用 node 启动。
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'build', 'server')

function copyDir(from, to) {
  if (!fs.existsSync(from)) throw new Error(`缺少目录：${from}`)
  fs.mkdirSync(to, { recursive: true })
  for (const name of fs.readdirSync(from)) {
    const src = path.join(from, name)
    const dst = path.join(to, name)
    if (fs.statSync(src).isDirectory()) copyDir(src, dst)
    else fs.copyFileSync(src, dst)
  }
}

function run(cmd, cwd = root) {
  console.log(`\n$ ${cmd}  (cwd: ${path.relative(root, cwd) || '.'})`)
  execSync(cmd, { cwd, stdio: 'inherit' })
}

console.log('== 清理 build/server ==')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })

// 不依赖 pnpm：直接用 npm 在各子包目录执行，兼容扣子编程云端沙箱（npm / pnpm 安装均可）
run('npm run build', path.join(root, 'apps', 'web'))
run('npm run build', path.join(root, 'apps', 'server'))

console.log('\n== 组装独立后台包 ==')
const srcPkg = JSON.parse(fs.readFileSync(path.join(root, 'apps/server/package.json'), 'utf8'))
const releasePkg = {
  name: 'cuoti-server',
  version: srcPkg.version,
  private: true,
  type: 'module',
  main: 'dist/index.js',
  scripts: { start: 'node dist/index.js' },
  dependencies: srcPkg.dependencies,
  engines: { node: '>=20.0.0' },
}
fs.writeFileSync(path.join(out, 'package.json'), JSON.stringify(releasePkg, null, 2) + '\n')

copyDir(path.join(root, 'apps/web/dist'), path.join(out, 'public'))
copyDir(path.join(root, 'apps/server/public/samples'), path.join(out, 'public/samples'))

// 用户协议正文随包发布：编译态 APP_ROOT=build/server，协议默认读 <APP_ROOT>/docs/legal
if (fs.existsSync(path.join(root, 'docs/legal'))) {
  copyDir(path.join(root, 'docs/legal'), path.join(out, 'docs/legal'))
} else {
  console.warn('⚠ docs/legal 不存在：独立包将缺少用户协议，登录页会提示 TERMS_NOT_DEPLOYED')
}

// 题库数据随包发布：编译态 APP_ROOT=build/server，默认读 <APP_ROOT>/assets/bank/questions.json
if (fs.existsSync(path.join(root, 'assets/bank'))) {
  copyDir(path.join(root, 'assets/bank'), path.join(out, 'assets/bank'))
  // 知识标签词表（T1/T3）：必须与题库一起随包，缺失会让知识标签/类似题失效
  const tagDict = path.join(out, 'assets', 'bank', 'knowledge-tags.json')
  if (!fs.existsSync(tagDict)) {
    throw new Error('知识标签词表缺失：assets/bank/knowledge-tags.json 未随 build/server 打包')
  }
} else {
  console.warn('⚠ assets/bank 不存在：独立包将退回内置演示题')
}

const distIndex = path.join(out, 'dist/index.js')
if (!fs.existsSync(distIndex)) throw new Error('后台编译产物缺失：build/server/dist/index.js')

const files = []
const walk = (d) => {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n)
    if (fs.statSync(p).isDirectory()) walk(p)
    else files.push(p)
  }
}
walk(out)
console.log(`\n✓ build/server 就绪：${files.length} 个文件`)
console.log('  启动：npm start（由 scripts/coze-start.mjs 启动 build/server/dist/index.js）')
