#!/bin/bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
if [[ "$(uname -s)" != Darwin ]]; then
  echo "此脚本仅支持 macOS。" >&2
  exit 1
fi
node -e 'if (process.versions.node.split(".")[0] !== "24") { console.error("请先切换到 Node.js 24。"); process.exit(1) }'
xcode-select -p >/dev/null
if [[ ! -w /Applications ]]; then
  echo "当前用户无法写入 /Applications，请先修正该目录的权限。" >&2
  exit 1
fi

pnpm_version="$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')"
pnpm() {
  npm exec --yes "--package=pnpm@$pnpm_version" -- pnpm "$@"
}
case "$(uname -m)" in
  arm64) arch=arm64; built_app="$PWD/dist/mac-arm64/Orca.app" ;;
  x86_64) arch=x64; built_app="$PWD/dist/mac/Orca.app" ;;
  *) echo "不支持的 Mac 架构。" >&2; exit 1 ;;
esac

printf '\n[1/3] 安装锁文件依赖（pnpm %s）\n' "$pnpm_version"
pnpm install --frozen-lockfile
pnpm -C mobile install --frozen-lockfile

printf '\n[2/3] 编译本机 %s 生产版本\n' "$arch"
ORCA_BACKGROUND_LAUNCH=1 CSC_IDENTITY_AUTO_DISCOVERY=false \
  pnpm run build:mac --dir "--$arch" -c.mac.identity=-
/usr/bin/codesign --verify --deep --strict "$built_app"
version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$built_app/Contents/Info.plist")"
[[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$built_app/Contents/Info.plist")" == com.stablyai.orca ]]
[[ "$("$built_app/Contents/Resources/bin/orca" --version)" == "$version" ]]
cmp resources/build/icon.icns "$built_app/Contents/Resources/icon.icns"

printf '\n[3/3] 安装到 /Applications/Orca.app；完成后自动重新打开\n'
install_dir="$(mktemp -d /Applications/.orca-install.XXXXXX)"
cleanup() {
  if [[ -d "$install_dir/previous.app" ]]; then
    printf '原版本备份保留在：%s/previous.app\n' "$install_dir" >&2
  else
    rm -rf "$install_dir"
  fi
}
trap cleanup EXIT

ditto "$built_app" "$install_dir/Orca.app"
app_pattern='^/Applications/Orca\.app/Contents/MacOS/Orca($| )'
if pgrep -f "$app_pattern" >/dev/null; then
  osascript -e 'tell application "/Applications/Orca.app" to quit'
  for ((attempt = 0; attempt < 30; attempt++)); do
    if ! pgrep -f "$app_pattern" >/dev/null; then break; fi
    sleep 1
  done
  if pgrep -f "$app_pattern" >/dev/null; then
    echo "Orca 尚未退出，安装已停止。请保存工作并退出 Orca 后重试。" >&2
    exit 1
  fi
fi
if [[ -e /Applications/Orca.app ]]; then
  mv /Applications/Orca.app "$install_dir/previous.app"
fi
if ! mv "$install_dir/Orca.app" /Applications/Orca.app; then
  if [[ -d "$install_dir/previous.app" ]]; then
    mv "$install_dir/previous.app" /Applications/Orca.app
  fi
  exit 1
fi
touch /Applications/Orca.app
if [[ "${ORCA_BACKGROUND_LAUNCH:-0}" == 1 ]]; then
  /Applications/Orca.app/Contents/MacOS/Orca > /tmp/orca-local-launch.log 2>&1 &
else
  open -a /Applications/Orca.app
fi
for ((attempt = 0; attempt < 30; attempt++)); do
  if /Applications/Orca.app/Contents/Resources/bin/orca status --json > "$install_dir/status.json" 2>/dev/null && \
    node -e 'const s=JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")); process.exit(s.ok && s.result.runtime.state === "ready" && s.result.runtime.appVersion === process.argv[2] ? 0 : 1)' "$install_dir/status.json" "$version"; then
    rm -rf "$install_dir/previous.app"
    printf '\n编译安装完成：%s\n应用：/Applications/Orca.app\n' "$version"
    exit 0
  fi
  sleep 1
done
echo "新版本已安装，但运行状态尚未就绪，请检查 Orca。" >&2
exit 1
