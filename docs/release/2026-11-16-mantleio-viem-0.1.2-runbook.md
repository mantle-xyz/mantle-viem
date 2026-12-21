# [runbook] @mantleio/viem 0.1.2 发正式版（output 边界修复）

Repo: https://github.com/mantle-xyz/mantle-viem

PR：

- #16（前置）：https://github.com/mantle-xyz/mantle-viem/pull/16 ：跳过会向真实网络发交易的 e2e 测试，修复 2 个已有的 lint 错误，不改发布代码
- #15（修复）：https://github.com/mantle-xyz/mantle-viem/pull/15

本次是**正式版**：版本号 `0.1.2`，发布后 `latest` 指向 0.1.2。

本次内容：

- 修复 `getTimeToNextL2Output` 的两处 output 边界错误，`getTimeToProve`、`waitForNextL2Output`、`waitToProve` 随之修复；
- Portal 版本缓存按 client 隔离；
- 补上 `package.json` 已声明但缺失的 `/actions`、`/utils` 入口；
- 提供 CommonJS 类型声明，`exports` 改为 `import` 和 `require` 各自指向一套声明。

### 分工

| 角色 | 负责 |
|---|---|
| 评审人 | 评审并批准 PR #16、PR #15 |
| 准备人 | Pre check；第 2 步 release PR |
| 发布人：jeremy.zhang（`@mantleio/viem` 的 npm 维护者） | 第 1、3、4、5 步：npm 发布、打 tag、复验 |

打 tag 需要 GitHub 仓库写权限。发布人没有的话，由准备人在 npm 发布成功后打 tag。

### 步骤

#### Pre check

1. 按顺序合并，两个 PR 都需要 code review 通过、无未决意见：

    1. 先合 PR #16，再合 PR #15。两者已确认可无冲突合并；先合 #16，main 上的检查就是安全的，`pnpm lint` 也会变绿。

    2. 合并方式选 **Create a merge commit**，不要用 Squash 或 Rebase。这样会保留 #15 原有的 6 个签名提交及其哈希，下文回滚预案中的 revert 依赖这些哈希。GitHub 网页生成的合并提交带签名，满足仓库的签名要求。

2. 手动校验（无 CI）。下面是 0.1.2 发布时实际执行的命令和预期，保留作记录；之后的版本按其后的“门禁命令”一节执行：

```bash
git checkout main && git pull
test ! -f .changeset/pre.json && echo "not in pre mode"   # 确认走正式版流程，预期输出 not in pre mode
pnpm install --frozen-lockfile
pnpm typecheck                     # 预期成功
pnpm lint                          # 预期 0 errors（6 条 warning 可忽略）
                                   # 注：release 提交 a0edcce 把 typesVersions 又展开成多行（见执行第 2 步），
                                   # 之后 main 上实际为 1 error；2026-12 的工具链提交已修正
SKIP_GLOBAL_SETUP=true pnpm exec vitest run .unit.test.ts --retry 0
                                   # 预期 4 个文件、37 条全部通过
pnpm build                         # cjs/esm/types/types-cjs 四套产物
                                   # 末行：emitted 71 CommonJS declarations to dist/types-cjs
pnpm check:package                 # 打包后在隔离消费者里检查四个入口、六种解析模式
                                   # 预期全部 ok，退出码 0
pnpm docs:build                    # 文档可构建
```

注意：

- 不要用 `pnpm test` 当发布检查：它是 `vitest dev` 监听模式，还会启动 anvil 并需要 fork RPC。离线检查用上面的 `.unit.test.ts`；
- 发布检查里不要跑 `pnpm format` 或 `pnpm lint:fix`：它们会改写文件。只用下面的只读命令。

##### 门禁命令（2026-12 起）

与 viem 上游一致：Biome 统一负责 lint 和 TS / JS / JSON 的格式，`tsc` 单独检查项目类型，Vitest 用 `--typecheck.only` 跑类型测试。dprint 已不再使用（`dprint.json` 已删除；`dprint` 依赖要等改锁文件时再移除）。

| 命令 | 用途 | 是否改写受 Git 跟踪的文件 | 通过条件 |
|---|---|---|---|
| `pnpm install --frozen-lockfile` | 按锁文件安装依赖；同时安装提交钩子 | 否（写 `node_modules` 和 `.git/hooks`） | 退出码 0；锁文件与 `package.json` 不一致时失败 |
| `pnpm lint` | `biome check .`：lint 规则 + TS / JS / JSON 格式 | 否 | 退出码 0、0 errors |
| `pnpm format:check` | `biome format .`：只查格式，是 `pnpm lint` 的子集，便于单独定位格式问题 | 否 | 退出码 0 |
| `pnpm typecheck` | `tsc --noEmit`：整个项目的类型 | 否（`incremental` 会生成被忽略的 `tsconfig.tsbuildinfo`） | 退出码 0 |
| `pnpm test:typecheck` | `vitest run --typecheck.only`：`*.test-d.ts` 类型用例 | 否（Vitest 运行时创建临时配置和缓存） | 退出码 0，且输出里确实执行了类型用例（0.2.0 时为 2 个文件、7 条） |
| `SKIP_GLOBAL_SETUP=true pnpm exec vitest run .unit.test.ts --retry 0` | 离线单元测试，不连网络 | 否（Vitest 写缓存） | 退出码 0，全部通过 |
| `pnpm build` | cjs / esm / types / types-cjs 四套产物 | 否（写被忽略的 `dist/`） | 退出码 0 |
| `pnpm check:package` | 打包后在隔离消费者里检查入口和类型解析 | 否（写系统临时目录） | 每项 ok，退出码 0 |
| `pnpm docs:build` | 构建文档站 | 否（写被忽略的 `site/docs/dist`） | 退出码 0 |
| `pnpm format` | `biome format --write .`：显式格式化 | **是** | 不用于检查 |
| `pnpm lint:fix` | Biome 自动修复 | **是** | 不用于检查 |

检查范围：Biome 检查仓库里的 TS / JS / JSON（含 `package.json`、`.mjs` 脚本），按 `biome.json` 的 `files.ignore` 跳过 `dist`、`coverage`、`CHANGELOG.md`、`tsconfig*.json`、`pnpm-lock.yaml` 等。Markdown（包括文档站页面）不在任何格式检查范围内。Biome 检查的是工作区里的文件，未跟踪的 `.ts` / `.js` / `.json` 草稿也会被检查。

warning 与失败的区别：warning 不改变退出码，命令仍算通过，记录下来即可。当前 `pnpm lint` 有 6 条已有 warning，都是 `initiate{ERC20,ETH,MNT}Withdrawal.test.ts` 里未使用的 `biome-ignore` 注释。只要出现 error 或退出码非 0，就是失败，不能当 warning 忽略。命令本身跑不起来（如脚本参数被工具移除）也算失败。

提交钩子：pre-commit 运行 `pnpm lint`，只读，不改写工作区或暂存区。有 error 时拦下提交，修正后重新提交即可，不需要 `SKIP_SIMPLE_GIT_HOOKS=1`。钩子检查的是工作区，不是暂存区：修正如果只在工作区、没有 `git add`，钩子会通过，但提交进去的仍是旧内容，所以修正后要先 `git add` 再提交。钩子由 `pnpm install` 的 `prepare` 安装；切到钩子配置不同的分支后，执行 `pnpm exec simple-git-hooks` 重新安装。同一仓库的所有 worktree 共用 `.git/hooks`。

3. 可选：发正式版前给测试同学一个测试包（不需要 npm 权限，也不会发布到 npm）

    ```bash
    # 在第 2 步构建好的 main 上执行
    npm pkg set version=0.1.2-rc.0      # 临时版本号，和正式版区分
    npm pack --ignore-scripts           # 生成 mantleio-viem-0.1.2-rc.0.tgz
    git checkout package.json           # 恢复版本号，不要提交
    ```

    测试同学在自己的项目里安装：`pnpm add /路径/mantleio-viem-0.1.2-rc.0.tgz`（或用 `npm install` 安装同一路径），viem 用项目原有版本。

#### 执行

1. 准备（发布人）

    ```bash
    npm whoami      # 预期 jeremy.zhang（或其他维护者：0xwh1sker / bitnetwork / yodagao）
    npm login       # 没有登录时执行
    ```

2. 生成版本（准备人，走 release PR，与 0.1.1 的 PR #7 相同）

    ```bash
    git config commit.gpgsign           # 必须是 true：仓库要求签名提交，未签名的提交无法合并
    git checkout main && git pull
    git checkout -b chore/release-0.1.2
    pnpm changeset status --verbose     # 预期：@mantleio/viem 0.1.2，来自 .changeset/fix-0-1-2.md
                                        # 不要用 pnpm release:check：它在 main 上会显示 NO packages
    pnpm release:version                # package.json 改为 0.1.2，生成 CHANGELOG，删除 .changeset/fix-0-1-2.md
    pnpm exec biome format --write package.json
                                        # changeset 会把 typesVersions 的单行数组展开成多行，
                                        # 不改回来，pnpm lint 会报错，提交钩子也会拦下提交
                                        # （0.1.2 的 release 提交 a0edcce 漏了这一步）
    git diff package.json               # 预期只有 "version" 这一行变化
    git status                          # 只应有 package.json、CHANGELOG.md、.changeset/fix-0-1-2.md（删除）
                                        # pnpm-lock.yaml 有变化时一并检查
    git add package.json CHANGELOG.md .changeset/    # 显式 add，勿 -am / git add .（docs/ 不提交）
    git commit -m "chore: release v0.1.2"
                                        # 钩子运行只读的 pnpm lint，不改写文件；
                                        # 0.1.2 当时的钩子会运行 dprint 改写全仓文件，所以用了 SKIP_SIMPLE_GIT_HOOKS=1
    git log -1 --format='%G? %s'        # 预期第一列为 G（已签名）
    git push -u origin chore/release-0.1.2
    gh pr create --base main --title "chore: release v0.1.2" \
      --body "Version bump and CHANGELOG for 0.1.2 (#15). No source changes."
    ```

    如果钩子拦下了提交：它只做检查，工作区和暂存区都没有被改动。按输出修正报错的文件（通常是上面的 `package.json` 格式），重新 `git add` 后再提交（钩子检查工作区，只改不 add 时钩子会通过，提交的却是旧内容）。

    评审并合并 release PR，同样选 **Create a merge commit**。第 3、4 步要求 main 最新提交是这个 PR 的合并提交，tag 也打在它上面，和 0.1.1 一致。

3. 发布（发布人，在合并了 release PR 的 main 上执行）

    ```bash
    git checkout main && git pull
    git log -1 --format='%h %s'         # 预期：Merge pull request #… from mantle-xyz/chore/release-0.1.2
    grep '"version"' package.json       # 预期 "version": "0.1.2"

    # 在 release 提交上重新构建，防止发布陈旧 dist（0.1.0 出过这个问题）
    pnpm install --frozen-lockfile
    pnpm build
    pnpm check:package                  # 必须全部 ok、退出码 0
    npm publish --dry-run --access public
                                        # 检查清单：版本 0.1.2，包含
                                        #   dist/types-cjs/package.json
                                        #   dist/esm/actions/index.js
                                        #   dist/esm/utils/index.js

    # 正式版：默认进 latest，不要带 --tag
    npm publish --access public --otp=<6位验证码>

    # 验证版本（--prefer-online 跳过 npm 本地缓存；刚发布完 CDN 可能还没刷新，仍是旧值时等一两分钟再查）
    npm view @mantleio/viem dist-tags --prefer-online   # 预期 latest: '0.1.2'
    ```

4. 打 tag（npm 发布成功后执行；打在 main 上 release PR 的合并提交，与 0.1.1 一致）

    ```bash
    git tag 0.1.2                       # 当前 main HEAD 即第 3 步确认过的合并提交
    git push origin 0.1.2

    # 验证 tag
    git log -1 --format='%h %s' 0.1.2   # 预期：Merge pull request #… chore/release-0.1.2
    git tag --list
    ```

    可选：仓库以往没有发 GitHub Release。如需补发：

    ```bash
    gh release create 0.1.2 --title "v0.1.2" --notes "见 CHANGELOG.md 的 0.1.2 一节"
    ```

5. 用注册表上的真实包复验（发布人或准备人）

    ```bash
    mkdir /tmp/verify-0.1.2 && cd /tmp/verify-0.1.2 && npm init -y > /dev/null
    npm install @mantleio/viem@0.1.2 viem@2.21.57
    # 放入提现报告里的只读复现脚本 repro-sdk-boundary.mjs
    node repro-sdk-boundary.mjs
                                        # 预期：latest 行 seconds=0
                                        #       latest+S 行与 latest+S−1 行相同
    npm pack @mantleio/viem@0.1.2
    git -C <仓库路径> show 0.1.2:scripts/check-package.mjs > check-package-0.1.2.mjs
                                        # 用 0.1.2 tag 的检查器：之后分支上的检查器还会检查
                                        # 0.1.2 没有的导出（如 mantleHoodiTestnet），必然失败
    node check-package-0.1.2.mjs --package ./mantleio-viem-0.1.2.tgz \
      --viem ./node_modules/viem \
      --typescript <仓库路径>/node_modules/typescript/bin/tsc
                                        # 不传 --viem / --typescript 时，检查器用脚本所在仓库的 viem 和 TypeScript，
                                        # 验证的就不是本项目安装的 viem@2.21.57
                                        # 预期：输出 "# viem 2.21.57"，14 项 ok，退出码 0
    ```

6. 版本发错时

    ```bash
    # 把 latest 指回 0.1.1
    npm dist-tag add @mantleio/viem@0.1.1 latest --otp=<6位验证码>
    ```

#### 文档上线

文档站（viem.mantle.xyz）按现有托管方式发布，PR 上有 Vercel 检查。顶栏版本号和 CHANGELOG **自动**取 `pkg.version`，无需手改。

本次没有新页面，也没有侧边栏改动。改动的页面：

- `getTimeToNextL2Output`：修正页头描述（原为从其他页面复制来的「Builds & prepares parameters…」）和正文首句，更新 Returns 说明；
- `getTimeToProve`：更新 Returns 说明，修正示例里的参数名（`receipt`、`targetChain`）。

验证：两页出现新的 Returns 说明（`seconds` 为 0 的两种情况），`getTimeToNextL2Output` 页头描述为「Estimates the time until an L2 output covering a provided L2 block number is submitted.」，顶栏版本号为 0.1.2。

### 回滚预案

1. **npm 不可撤销**（超过 72 小时无法 unpublish）：

    - 轻问题：立即发 0.1.3 patch；

    - 重问题：先执行 `npm dist-tag add @mantleio/viem@0.1.1 latest` 把 latest 指回 0.1.1，再执行 `npm deprecate @mantleio/viem@0.1.2 "use 0.1.1 instead"`，通知下游锁定旧版本。

2. 每项修复是单独的提交，可以单独 revert 后发 patch（revert 提交同样需要签名）。revert 之后、生成 patch 之前，先重跑 `pnpm typecheck` 和离线套件（`SKIP_GLOBAL_SETUP=true pnpm exec vitest run .unit.test.ts --retry 0`）：

    - 模块解析或类型问题：revert `70c6eee`（`exports` 拆成 `import` 和 `require` 两套）。这是本次对消费者影响面最大的改动，出问题时优先排查它；

    - 倒计时数值问题：revert `c0e4065`，但保留它新增的共享测试替身 `test/src/fakeL1.ts`（`43c5808` 的 `getPortalVersion.unit.test.ts` 也导入它，整笔 revert 后类型检查和离线套件都会因缺少模块失败）：

        ```bash
        git revert --no-commit c0e4065
        git checkout HEAD -- test/src/fakeL1.ts   # 恢复被 revert 删掉的共享 fixture
        git commit                                # 使用 revert 预填的提交信息
        ```

    - Portal 版本缓存问题：revert `43c5808`；

    - 子路径入口问题：revert `57eac4d`，`/actions` 和 `/utils` 会回到 0.1.1 时不可用的状态。

    `70c6eee` 一并引入了 `check:package` 和检查器，`57eac4d` 提供了检查器要验证的 `/actions`、`/utils` 入口。revert 这两笔中的任一笔后，`pnpm check:package` 无法照常通过，发 patch 前要相应调整这一步。

3. 文档问题：revert `4f14f2f`（`getTimeToNextL2Output` 页头描述），或 `bc89e72` 中的文档改动，重新部署。
