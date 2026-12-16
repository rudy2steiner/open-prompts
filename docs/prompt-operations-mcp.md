# 提示词运营 MCP

站点在 `/mcp` 提供无状态的 Streamable HTTP 服务。Web 提交和 MCP 共用 X 导入及提交校验，记录仍进入现有待审核流程。

## 本地验收

新 worktree 可从 `wrangler.example.jsonc` 创建本地 `wrangler.jsonc`，配置独立的本地 D1 绑定 `DB`。安装依赖后执行：

```sh
npx wrangler d1 migrations apply <本地数据库名称> --local
export PROMPT_MCP_TOKEN="$(openssl rand -hex 32)"
npx next dev --port 3107
```

在同样配置令牌的终端运行端到端测试。测试会向本地库写入一条记录，每次使用一条本地库尚未收录、带示例图的公开 X 帖子：

```sh
PROMPT_MCP_X_URL='https://x.com/author/status/123456789' npx tsx tests/prompt-mcp.e2e.ts
```

## Agent 配置

受控客户端配置一个 Streamable HTTP 连接，地址为 `/mcp`，通过 `Authorization: Bearer <token>` 传入 `PROMPT_MCP_TOKEN`。同一个令牌可以调用分类查询、检查来源、投稿和发布工具，仅配置给受信任的运营客户端。

## 运营流程

1. 用 `list_prompt_categories` 判断优先补充的分类，再通过 Agent 可用的 X 搜索能力找近期公开原帖。
2. 调用 `inspect_x_post`。跳过 `duplicate` 和 `missing_image`，保留原帖的创作意图并整理英文标题、英文简介和可复用的英文提示词。
3. 调用 `submit_prompt`。Nano Banana 3 条目使用 `modelId: "nanoBanana3"`。服务端会重新核对来源、作者、配图和现有记录，返回 `pending` 或已有条目的 `duplicate`。两种结果都提供条目 ID。
4. 投稿结果为 `pending` 时，调用 `publish_prompt`。工具只批准此 MCP 创建的公开待审条目，每个 UTC 日最多批准 7 条。返回 `approved`、详情路径和公共画廊数据源的 `galleryVisible`。
5. 汇报发布链接、重复条目和失败原因。公开页面仍可能受边缘 HTML 缓存影响，验收时用公开画廊及详情页单独核对渲染。
