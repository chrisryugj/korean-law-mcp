import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"
import { dirname, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const buildDir = resolve(root, "build")
const sourceDir = resolve(root, "src")
const packageJson = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"))

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function walk(directory) {
  const entries = []
  for (const name of readdirSync(directory)) {
    const path = resolve(directory, name)
    if (statSync(path).isDirectory()) entries.push(...walk(path))
    else entries.push(path)
  }
  return entries
}

function sourcePathForBuildFile(buildFile) {
  const relativeBuildPath = relative(buildDir, buildFile)
  if (relativeBuildPath.endsWith(".d.ts")) {
    return resolve(sourceDir, relativeBuildPath.slice(0, -".d.ts".length) + ".ts")
  }
  if (relativeBuildPath.endsWith(".js")) {
    return resolve(sourceDir, relativeBuildPath.slice(0, -".js".length) + ".ts")
  }
  return undefined
}

function assertPathInPackage(path, label) {
  const resolved = resolve(root, path)
  assert(resolved === root || resolved.startsWith(`${root}${sep}`), `${label} resolves outside the package.`)
  assert(existsSync(resolved), `${label} is missing from the clean build: ${path}`)
}

function verifyExportTargets(value, label = "exports") {
  if (typeof value === "string") {
    if (value.includes("*")) {
      const prefix = value.slice(0, value.indexOf("*"))
      assertPathInPackage(prefix, label)
    } else {
      assertPathInPackage(value, label)
    }
    return
  }
  if (value && typeof value === "object") {
    for (const [key, target] of Object.entries(value)) verifyExportTargets(target, `${label}.${key}`)
  }
}

function packedFiles() {
  // Windows에서는 npm이 .cmd 심링크라 shell 없이 spawnSync("npm", ...)하면
  // ENOENT/EINVAL로 실패한다. 인자는 정적 리터럴이므로 shell 문자열로 합쳐
  // 실행해도 명령어 인젝션 면이 없다(DEP0190 회피: args 배열 대신 단일 문자열).
  const result = spawnSync("npm pack --dry-run --json --ignore-scripts", {
    cwd: root,
    encoding: "utf8",
    shell: true,
  })
  if (result.status !== 0) {
    throw new Error(`npm pack --dry-run failed:\n${result.stderr || result.stdout}`)
  }
  const output = result.stdout.trim()
  const start = output.indexOf("[")
  assert(start >= 0, "npm pack --dry-run did not return JSON.")
  const pack = JSON.parse(output.slice(start))
  assert(Array.isArray(pack) && pack.length === 1 && Array.isArray(pack[0].files), "npm pack --dry-run returned an unexpected file list.")
  return pack[0].files.map(file => file.path)
}

export function verifyPackageArtifacts() {
  assert(existsSync(buildDir), "build/ is missing. Run npm run build before verification.")

  for (const buildFile of walk(buildDir)) {
    const sourceFile = sourcePathForBuildFile(buildFile)
    if (sourceFile) {
      assert(existsSync(sourceFile), `Stale build output has no source module: ${relative(root, buildFile)}`)
    }
  }

  assertPathInPackage(packageJson.main, "main")
  assertPathInPackage(packageJson.types, "types")
  for (const [name, target] of Object.entries(packageJson.bin ?? {})) {
    assertPathInPackage(target, `bin.${name}`)
  }
  verifyExportTargets(packageJson.exports)

  // MCP 레지스트리 메타(server.json)가 게시 버전·mcpName 과 어긋나면 레지스트리 등록이 거부된다
  const serverJson = JSON.parse(readFileSync(resolve(root, "server.json"), "utf8"))
  assert(serverJson.version === packageJson.version, `server.json version ${serverJson.version} ≠ package.json ${packageJson.version}`)
  assert(serverJson.name === packageJson.mcpName, `server.json name ${serverJson.name} ≠ package.json mcpName ${packageJson.mcpName}`)

  // Claude 플러그인 매니페스트 버전도 게시 버전과 맞춘다(디렉터리·마켓플레이스에 그대로 노출된다)
  const pluginJson = JSON.parse(readFileSync(resolve(root, ".claude-plugin/plugin.json"), "utf8"))
  const marketplaceJson = JSON.parse(readFileSync(resolve(root, ".claude-plugin/marketplace.json"), "utf8"))
  assert(pluginJson.version === packageJson.version, `.claude-plugin/plugin.json version ${pluginJson.version} ≠ package.json ${packageJson.version}`)
  // 플러그인은 로컬 npx 대신 공개 서버에 붙는다(디렉터리 정책 보류 사유 "고정 npx 실행·lockfile 설치" 제거)
  const pluginServer = pluginJson.mcpServers["korean-law"]
  assert(pluginServer.type === "http" && pluginServer.url === "https://mcp.gomdori.app/law" && !pluginServer.command, `.claude-plugin/plugin.json mcpServers must be the remote http server https://mcp.gomdori.app/law`)
  assert(!pluginServer.headers && !pluginJson.userConfig, "Claude directory plugin must use the shared quota without collecting credentials")
  for (const plugin of marketplaceJson.plugins) {
    assert(plugin.version === packageJson.version, `.claude-plugin/marketplace.json ${plugin.name} version ${plugin.version} ≠ package.json ${packageJson.version}`)
  }
  // 디렉터리 제출본은 plugins/korean-law(레포 맨 위에 두면 package-lock 때문에 "lockfile 설치"로 보류).
  // 맨 위 사본은 옛 제출을 거둘 때까지 남긴다: 두 사본이 갈라지지 않게 글자 그대로 같아야 한다
  for (const rel of [".claude-plugin/plugin.json", ".claude-plugin/icon.png", "skills/korean-law/SKILL.md"]) {
    const a = readFileSync(resolve(root, rel)), b = readFileSync(resolve(root, "plugins/korean-law", rel))
    assert(a.equals(b), `plugins/korean-law/${rel} must match ${rel}`)
  }
  // ChatGPT 플러그인 디렉터리 제출본(plugins/chatgpt/korean-law, ZIP 으로 올림)도 게시 버전·공개 서버 주소를 맞춘다
  const gptPlugin = JSON.parse(readFileSync(resolve(root, "plugins/chatgpt/korean-law/plugin.json"), "utf8"))
  const gptMcp = JSON.parse(readFileSync(resolve(root, "plugins/chatgpt/korean-law/mcp.json"), "utf8"))
  assert(gptPlugin.version === packageJson.version, `plugins/chatgpt/korean-law/plugin.json version ${gptPlugin.version} ≠ package.json ${packageJson.version}`)
  assert(gptMcp.mcpServers["korean-law"]?.url === "https://mcp.gomdori.app/law/openai", `plugins/chatgpt/korean-law/mcp.json must point to https://mcp.gomdori.app/law/openai`)

  const allowedTopLevel = new Set(["README.md", "LICENSE", "NOTICE", "package.json"])
  const files = packedFiles()
  for (const file of files) {
    assert(file.startsWith("build/") || allowedTopLevel.has(file), `Unexpected packed artifact: ${file}`)
    assert(!file.includes("sse-server"), `Stale server artifact would be published: ${file}`)
  }
  // 별표 파싱 자식 프로세스 스크립트가 빠지면 parseAnnexFile 이 조용히 같은 프로세스 파싱으로 돌아가 서버를 다시 막는다(4.15.40)
  assert(files.includes("build/lib/annex-parse-child.js"), "build/lib/annex-parse-child.js must be packed (annex parsing runs in a child process)")

  console.log(`package artifacts verified (${files.length} packed files)`)
}

verifyPackageArtifacts()
