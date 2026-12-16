# 邮箱注册与密码登录

登录页和站点弹窗共用 `AuthForm`。用户可以使用 Google 或邮箱密码。密码登录不发送邮件。注册和重置密码需要邮箱验证码。管理员仍由环境变量维护，不能通过公开接口注册或重置。

## 环境准备

1. 在 Workers Paid 账号启用 `auth.open-prompts.com` 的 Email Sending，检查 DKIM、SPF 及退信 MX。发件地址为 `noreply@auth.open-prompts.com`。自托管时同时替换 Wrangler 白名单和发信路由中的地址。
2. 按 `wrangler.example.jsonc` 配置 `DB`、`EMAIL`、`AUTH_LIMIT`。命名环境不继承这些绑定。正式站配置独立的 `NEXTAUTH_SECRET` 及正确的 `NEXTAUTH_URL`。
3. 执行 `npx wrangler d1 migrations list open-prompts --remote` 核对待应用项，再执行 `npx wrangler d1 migrations apply open-prompts --remote`。本地使用 `--local`。新增表为 `p_email_codes`。
4. 本地默认模拟投递。要从本地实际发送邮件，在本地 Wrangler 配置的 EMAIL 对象中临时设置 `"remote": true` 并重启开发服务。DB 保持本地绑定。真实邮件会消耗发信额度。

## 验收

- 执行 `npx tsx --test tests/email-code.test.ts`。验证码为六位数字，五分钟有效，每邮箱一分钟内只能发送一次，五次错误后失效。每个 IP 每分钟最多请求五次发信，密码登录按邮箱限流。Workers 限流按边缘节点生效。
- 使用可收信的测试邮箱访问 `/login?mode=signup`，设置密码并验证邮件。确认自动登录，退出后重新用密码登录。旧的未验证密码账号需先重置密码。已注册邮箱不能通过重复注册覆盖密码。
- 通过忘记密码获取重置验证码，验证后设置新密码。重置票据只能使用一次，与原验证码共享到期时间。旧密码应失败，新密码应成功。新版本签发的普通密码会话在重置后失效。
- 验收期间不要记录验证码、重置票据、密码或会话 Cookie。
