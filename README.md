# Cardfolio 卡簿

自托管的多币种信用卡管家：卡片、账单、消费、年费和权益集中管理。每个账户独立登录，数据保存在你自己部署的服务器上。

## 功能

- **卡片**：按真实比例渲染卡面，提供 11 种主题，也可以上传自己的卡面图片。支持 Visa、Mastercard、银联、American Express、JCB、Discover 和 Diners Club 的标识。常用地区一键选择，地区会自动带出结算币种，外币账户用 chip 添加。
- **权益**分三类，各有对应的交互：
  - **可用额度**：用一次少一次，例如贵宾厅 6 次/年、每月 $10 打车额度。按自然月/季/半年/年或用卡年度自动重置，也支持"每月 2 次、每年最多 6 次"这样的双层上限。可以一键记录使用。
  - **达标任务**：例如年费刷免、首刷礼。根据关联卡片的消费记录自动统计笔数和金额，支持"单笔至少"门槛，个别交易可以排除，也可以手动补记。
  - **保障与服务**：例如道路救援、航延险，只保存条款和使用方式。
  - 多张卡可以共享同一份额度；总览按紧急程度提醒即将清零的额度和快截止的任务。
- **消费**：原币和入账金额分开记录。外币消费按消费日的参考汇率（Frankfurter）折算，也可以填写账单上的实际入账金额，系统会反推出精确汇率。
- **账单**：根据账单日和还款规则（固定日或账单日后 N 天）自动推算还款日。出账后，记录过账单或本期有消费的卡会提示录入：可以一键按本期已记录的消费合计记账（多币种卡按币种分别记），也可以修改金额后再记。
- **年费**（在卡片页的「年费」视图）：年费日提醒、刷免进度、每年的处理结果（已减免、已缴纳、积分抵扣）。刷免任务可以设为「达成后免除年费」，标记兑现时自动把对应的年费记为已减免。卡片详情按用卡年度估算权益价值，并和年费对比。
- **模板**：把一张卡的资料和全部权益存为模板，添加同款卡时一并创建。模板可以导入和导出 JSON。
- **分账**（在设置里开启）：添加成员，把副卡或代付的消费整笔或部分金额划给对方，可以在消费页批量划分；记录对方的还款，按币种查看谁还欠你多少。被划走的消费仍计入这张卡的刷免进度。成员可以关联到对方的账号：对方接受邀请后，能在自己的账号里只读查看你划给 TA 的消费、还款和待还金额，看不到你的其他数据；任何一方都可以解除关联。
- **API**：用 API 密钥从快捷指令、脚本或其他记账工具推送消费，按 `ref` 去重，详见下文。
- **账户**：在设置里修改密码（其他设备会随之退出登录），或删除账户及其全部数据。配置邮件后，忘记密码可以在登录页收取重置链接（1 小时内有效，只能用一次，用后其他设备退出登录）。
- **管理后台**：第一个注册的账户自动成为管理员。管理员在主界面和普通用户一样，从头像菜单进入独立的管理后台：
  - **概览**：用户数、近 30 天登录、卡片合计，以及上线检查（站点地址、邮件、注册、HTTPS 与安全 Cookie）和版本、运行时长、数据库大小。
  - **用户**：新建账户（有邮件时发设置密码的链接，3 天内有效；没有邮件时给一次性临时密码）、授权或取消管理员、重置密码、删除用户，可以看到每个账户最近一次登录。系统始终保留至少一位管理员。
  - **站点**：站点地址和公开注册开关。关闭公开注册后，收到分账邀请的邮箱仍然可以注册。
  - **邮件**：发信方式和测试邮件。
- **邮件**：支持 SMTP（SSL/TLS、STARTTLS 或不加密，不加密时不允许发送密码）和 [Cloudflare Email Service](https://developers.cloudflare.com/email-service/)（走 HTTPS 接口，服务器无法连接外网 SMTP 端口时也能用）。用于找回密码、管理员重置、新建用户和分账邀请。SMTP 密码和 API Token 只写不读，不会再返回给浏览器。

## 技术栈

前端使用 React 19、TypeScript 7、Vite 8、Tailwind CSS 4 和 shadcn/ui（Base UI，Rhea 风格），配合 TanStack Router/Query、React Hook Form + Zod、date-fns、Vitest 和 oxlint。卡组织标识来自 [react-svg-credit-card-payment-icons](https://github.com/marcovoliveira/react-svg-credit-card-payment-icons)。

后端是 Go 单二进制，内嵌前端，用 SQLite（modernc，无 CGO）存储，bcrypt 存密码，用 HttpOnly Cookie 维持会话。币种代码和小数位由 `web/src/data/currencies.json` 定义（现行 ISO 4217），前后端共用这一份表，金额换算的取整规则在两端完全一致。

## 本地开发

Node、pnpm、Go 和 GoReleaser 由 mise 管理。首次使用时先运行 `mise trust`。

```sh
mise install
mise run setup
mise run dev
```

打开 <http://localhost:5173>，注册账户即可开始使用。

## 数据

每个账户的卡包是一份 JSON（`schema: 2`），存在 `wallets` 表里。写入时须带上当前版本（`If-Match`），服务端会完整校验后再保存：币种必须属于对应卡片，权益类型和计数必须匹配，使用记录不能超出有效期。

数据库内容可由服务器管理员读取。请限制数据目录及备份的访问权限。

## API

在「设置 → API」创建密钥后，可以从快捷指令、脚本或其他记账工具推送消费。密钥只在创建时显示一次，服务器只保存哈希，可以随时撤销。请求头带 `Authorization: Bearer <密钥>`，正文为 JSON：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/expenses` | 记一笔消费。新建返回 201，重复的 `ref` 返回已有记录（200） |
| GET | `/api/v1/cards` | 列出卡片（ID、银行、卡名、尾号、结算币种） |
| GET | `/api/v1/expenses?from=&to=&card=` | 按日期和卡片查询消费 |
| DELETE | `/api/v1/expenses/{id}` | 删除一笔消费 |

消费字段：`card`（卡片 ID 或卡号后四位）、`amount`、`name` 必填。`currency` 默认取卡片的主结算币种，`account` 是入账币种。外币消费可以用 `settled` 填账单上的入账金额，不填就按当天参考汇率折算。`date` 接受 `YYYY-MM-DD` 或带时区的时间，默认今天。`ref` 是外部唯一编号，调用方重试时不会重复记账。开启分账后可以用 `person`（成员名字或 ID）把这笔消费整笔划给成员。正文里拼错或多余的字段会被拒绝。

```sh
curl -X POST https://你的域名/api/v1/expenses \
  -H "Authorization: Bearer cf_…" \
  -H "Content-Type: application/json" \
  -d '{"card":"8821","amount":"128.50","name":"星巴克","ref":"sms-20261128-001"}'
```

密钥请当作密码保管。API 按来源地址限流，每分钟 120 次。

## 部署

```sh
mise run build
mise run start
```

生产二进制内置前端，同一端口同时提供页面和 `/api`。部署时持久化并备份 SQLite 文件，并放在 HTTPS 反向代理之后。注册和登录按直连地址限流，每分钟 30 次；找回密码等敏感操作另有限流，同一邮箱每分钟最多收到一封重置邮件。

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| CARDFOLIO_ADDR | 127.0.0.1:8080 | 监听地址 |
| CARDFOLIO_DB | data/cardfolio.db | SQLite 文件路径 |
| CARDFOLIO_SECURE_COOKIE | 未设置 | 在 HTTPS 反向代理之后设为 1 |

部署后先注册自己的账户，它会成为管理员。然后从头像菜单进入管理后台，按「概览」里的上线检查逐项设置：在「站点」填写站点地址（邮件里的链接指向这里，不取自请求头），在「邮件」选择发信方式：

- **SMTP**：服务器、端口、加密方式、用户名和密码。常见组合是 465 + SSL/TLS 或 587 + STARTTLS。
- **Cloudflare**：先在 Cloudflare 控制台的 Email Service 里添加并验证发信域名，再创建带有「Email Sending: Edit」权限的 API Token，填写账户 ID 和 Token。发件地址须属于已验证的域名。

没有配置邮件时，管理员在「用户」里重置密码或新建账户会得到一个一次性临时密码，需要自己转告用户。管理员本人忘了密码或失去了管理员身份，可以在服务器上（使用同一个 `CARDFOLIO_DB`）运行：

```sh
./cardfolio reset-password user@example.com   # 生成临时密码，并让该账户所有已登录的设备下线
./cardfolio make-admin user@example.com       # 把账户设为管理员
```

## 下载与发布

在 [GitHub Releases](https://github.com/imbytecat/cardfolio/releases) 下载对应平台的压缩包，用 `checksums.txt` 校验后运行 `./cardfolio`（Windows 为 `cardfolio.exe`），然后打开 <http://localhost:8080>。

向 main 推送或提交 PR 时，GitHub Actions 会运行测试和生产构建。推送 `v` 开头的标签后，GoReleaser 会构建六个平台的包并发布。本地可以用 `mise exec -- goreleaser release --snapshot --clean` 验证。

## 验证

`mise run test` 依次运行 Go 测试、Vitest、TypeScript 检查和 oxlint；`mise run build` 验证生产构建。
