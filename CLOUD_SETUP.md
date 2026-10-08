# 启用邮箱登录与云同步

本地游客功能已实现，无需云端配置。当前仓库没有实际 Supabase 项目凭据，因此真实邮件发送、数据库策略和跨设备同步需要部署后再验收。

1. 在 Supabase 创建项目，在 SQL Editor 依次运行 `supabase/schema.sql` 和 `supabase/upgrade-v2.sql`。后者新增账号状态、个人菜谱、自定义食材、审核队列和公共菜库，以及按账号隔离的访问策略。
2. 将 `.env.example` 复制为 `.env.local`，填写项目 URL 与公开 anon key。不要填写 service-role key；网站不需要它。重启开发服务。
3. 开启 Email 登录，设置生产网站地址。配置实际邮件发送所需的 SMTP。在 Magic Link 邮件模板中加入 `{{ .Token }}`，让用户收到验证码，而非仅收到登录链接。参见 [Supabase 邮箱验证码文档](https://supabase.com/docs/guides/auth/auth-email-passwordless)。
4. 管理员先正常邮箱登录，再由项目所有者在 SQL Editor 将该账号 ID 写入 `public.recipe_admins`。普通用户不能给自己授予审核权限。管理员登录后出现“公共菜谱审核”入口。

```sql
-- 用实际管理员账号 ID 替换占位内容。
insert into public.recipe_admins(user_id) values ('管理员的账号UUID');
```

## 保存和发布规则

- 游客、账号 A、账号 B 使用不同的本机存储区。旧版记录迁移为游客设置；旧算法菜单需重新生成。
- 新账号没有云端记录时，用户可主动导入游客内容；已有账号优先读取其云端数据。
- `save_user_state` 在数据库事务中核对修订号，并同步个人菜谱与自定义食材。修改冲突时返回云端快照，页面让用户选择整份本机或云端内容。
- 断网修改保留在本机。恢复联网时重试，也可点击“重试同步”。用户退出/切换账号时立即切换存储区。
- 投稿保存为快照；只有审核通过后进入公共菜库。重新发布同一个个人菜谱时更新公共内容，保留公共 ID 和用户对该菜品的反馈。
- 公共数据包含菜谱与原料内容，不包含身体资料、预算、价格偏好或邮箱。访问策略参考 [Supabase RLS 文档](https://supabase.com/docs/guides/database/postgres/row-level-security)。

## 接口

- `POST /api/plans`：身体资料、原始偏好、价格 → 原始请求和方案列表。
- `POST /api/recipes/calculate`：`{recipe, prices?}` → 完整性、缺失项、整道菜/每份营养上下限、标准用量与食用成本；也兼容直接提交菜谱对象。
- `GET/POST/DELETE /api/recipes/personal`：登录用户自己的菜谱；写操作携带云端修订号，冲突返回409。页面离线编辑先保存本机，再通过状态事务同步。
- `GET/POST /api/recipes/submissions`：读取可访问的投稿，或提交完整菜谱。
- `POST /api/recipes/review`：管理员通过、退回或拒绝；服务器再次验证管理员身份及营养计算资料。
- 需登录的接口使用 `Authorization: Bearer <access_token>`。公共库只提供已发布菜谱。

## 上线验收

使用两个独立测试邮箱，验证收码与登录、已有账号不被游客覆盖、两账号隔离、两个设备恢复、断网修改后重试，以及两设备同时修改后的冲突选择。验证普通账号不能查看其他人的私人菜谱、审核投稿或写入公共库。可使用 `tests/cloud.integration.test.ts` 的配置项执行数据库隔离和修订冲突测试；验证码发送和输入仍需用实际邮箱验收。
