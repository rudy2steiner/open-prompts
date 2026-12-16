# 免费复刻同款活动

活动入口在顶部导航、吸顶横幅、页脚和符合活动条件的模板详情页。用户登录后上传一张自己的图片，可以沿用或修改预填的提示词，使用 GPT Image 2 免费生成一张低画质 1K 图片。成功后可下载或前往定价页继续购买。

## 开关与预算

- 在目标 D1 上应用 `0005_remake_campaign.sql` 至 `0007_remake_placements.sql`。设置 `PROMPT_TRIAL_START` 为 ISO 8601 UTC 开始时间，留空关闭。可用 `PROMPT_TRIAL_END` 指定截止时间，留空时默认运行 7 天。
- 设置 `PROMPT_TRIAL_IMAGE_PROVIDER=openai` 和服务端 `OPENAI_API_KEY` 可让活动直连 OpenAI。未设置活动服务商时沿用默认服务商。
- 每账号一次成功名额，总计最多 200 次成功出图。正在生成的任务保留名额，失败或 15 分钟未完成释放名额。
- 预算 US$10，按每次提交预留 US$0.05，服务端最多放行 200 次，失败与超时也消耗一次提交预算。以生成服务商账单核对实际支出。

## 查看漏斗

登录管理后台后，点击「免费生成活动」进入 `/zh/admin/remake`，按模板查看活动数据与预算占用。

入口点击率按本期活动、入口和访客去重。置顶横幅和模板详情分别用点击访客数除以曝光访客数。

`p_remake_events` 保存入口曝光、开始、购买入口点击三个行为，同一浏览器、模板和步骤去重。用浏览器访客 ID 关联 `p_remake_claims` 的模板和试做结果，再用登录账号关联已支付订单。首购定义为活动成图后 7 天内出现该账号历史上的第一笔支付。统计不写入原始提示词或照片。

```sql
SELECT template, stage, COUNT(*) AS visitors
FROM p_remake_events
GROUP BY template, stage;

SELECT template, COUNT(DISTINCT owner_id) AS users_who_tried,
       COUNT(*) AS attempts,
       COUNT(DISTINCT CASE WHEN status = 'succeeded' THEN owner_id END) AS users_with_results
FROM p_remake_claims
GROUP BY template
ORDER BY users_who_tried DESC;

WITH first_payment AS (
  SELECT owner_id, MIN(paid_at) AS paid_at
  FROM p_orders
  WHERE status = 'paid' AND paid_at IS NOT NULL
  GROUP BY owner_id
)
SELECT c.template, COUNT(*) AS successful_users, COUNT(p.owner_id) AS first_time_buyers
FROM p_remake_claims c
LEFT JOIN first_payment p ON p.owner_id = c.owner_id
  AND p.paid_at >= c.updated_at AND p.paid_at < c.updated_at + 604800000
WHERE c.status = 'succeeded'
GROUP BY c.template;
```
