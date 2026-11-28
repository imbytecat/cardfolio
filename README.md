# Cardfolio 卡簿

多用户、多币种信用卡工作台。每个人使用自己的邮箱和密码登录，独立管理卡片、消费、账单、年费和权益。前端使用 React、TypeScript 和 Vite，Go API 使用 SQLite 保存账户数据。

## 本地启动

Node、pnpm、Go 和 GoReleaser 由 mise 管理。前端按 `web/pnpm-lock.yaml` 安装依赖。请在项目根目录运行以下命令。首次使用本仓库的 mise 配置时，先运行 `mise trust`。

```sh
mise install
mise run setup
mise run dev
```

打开 <http://localhost:5173>，选择「注册」创建账户。新账户从空卡包开始。开发服务器默认在本机提供服务。

## 使用

- 在「我的卡包」添加卡片，可手动填写、选用示例模板或复用个人模板。只需保存银行、产品、结算币种等管理信息。卡号尾四位和账期可稍后补充。
- 在「消费记录」录入付款卡、消费币种和日期，可按当日参考汇率折算入账金额，也可手填银行汇率。消费明细和实际出账金额分开记录。[Frankfurter API](https://frankfurter.dev/)
- 「账单管理」跟踪还款，「年费管理」记录费用和减免条件。「权益中心」支持按日期、次数和金额跟踪个人规则，也能给多张卡设置共享额度。
- 「权益中心 → 我的模板」可自建、复制或从 JSON 文件导入产品模板。文件格式与 `web/src/data/benefit-guide.json` 相同。模板只加入当前用户的账户；若曾从旧版预设建卡，导入原模板文件可恢复产品关联。
- 可在添加或编辑卡片时使用产品图库或导入个人卡面。产品图按需从来源网站加载。上传图片应使用作品图，避免上传包含完整卡号的照片。[CardArt 使用条款](https://cardart.cc/terms)
- 可用 `mise run catalog` 刷新公开卡面索引。索引来自 Offer Optimist、中国银行和招商银行，维护命令需要 curl。[美国目录与许可证](https://github.com/andenacitelli/credit-card-bonuses-api) · [中国银行目录](https://www.bankofchina.com/bcservice/bc1/)

## 账户与数据

`accounts` 保存邮箱和 bcrypt 密码哈希，`sessions` 保存会话令牌哈希、所属账户和有效期。每个账户对应一行 `wallets`，主键 `user_id` 同时是账户外键。该行的 JSON 包含卡片、账单、消费、权益和模板。

浏览器通过 HttpOnly Cookie 登录，通过 `GET /api/me/wallet` 和 `PUT /api/me/wallet` 读写自己的卡包。服务端从会话解析用户 ID，再按该 ID 查询或更新。写请求还须携带当前卡包的版本标签；过期标签或切号前打开的编辑窗口不能覆盖另一份卡包。退出后服务器撤销会话，页面返回登录界面。

旧版数据库首次启动时在事务内迁移，保留已有账户、卡包、版本及有效会话。旧版匿名卡包如曾存于浏览器，仍在原设备中，系统不会自动将其分配给某个账户。

## 部署

```sh
mise run build
mise run start
```

生产二进制内置 Web 前端，并在同一端口提供页面和 `/api`。部署时持久化并备份 SQLite，使用 HTTPS 反向代理；在不同设备访问同一个域名即可登录自己的账户。注册和登录采用 `httprate` 限流，同一直接连接地址每分钟共用 30 次请求额度。使用反代时，该额度按代理地址计算。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| CARDFOLIO_ADDR | 127.0.0.1:8080 | Go 监听地址 |
| CARDFOLIO_DB | data/cardfolio.db | SQLite 文件路径 |
| CARDFOLIO_SECURE_COOKIE | 未设置 | 在 HTTPS 反向代理后设为 1 |

数据库里的卡包内容可由服务器管理员读取。限制数据库目录及备份的访问权限。

## 下载和发布

从 [GitHub Releases](https://github.com/imbytecat/cardfolio/releases) 选择 Linux、macOS（darwin）或 Windows，以及 amd64 或 arm64 架构。对照同一版本的 `checksums.txt` 校验下载，解压后运行 `./cardfolio`（Windows 为 `cardfolio.exe`），打开 <http://localhost:8080>。数据库默认保存在启动目录下的 `data/`，也可以用 `CARDFOLIO_DB` 指定固定路径。

推送到 main 或向 main 提交 PR 时，GitHub Actions 会运行测试和生产构建。维护者在待发布提交上推送 `v` 开头的版本标签后，Actions 会通过 GoReleaser 构建六个平台包并上传到 GitHub Release。本地可用 `mise exec -- goreleaser release --snapshot --clean` 验证相同配置。

## 验证

`mise run test` 运行 Go 测试、前端业务测试、TypeScript 检查和 lint。`mise run build` 验证生产构建。
