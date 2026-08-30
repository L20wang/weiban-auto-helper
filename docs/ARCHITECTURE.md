# 微伴助手架构与防风控机制解析

## 1. 业务鉴权架构
微伴安全教育平台（`weiban.mycourse.cn`）通过高校统一身份认证（CAS / SSO）完成免密鉴权：
1. **SSO 登录入口**：高校迎新系统通过调用 `yx_aqjydtan_app` 接口生成带有时效签名的跳转链接 `jumpByOuterSystem.do?sign=...&userName=...&tenantCode=...`。
2. **Session 与 Token**：鉴权成功后分配 `token` 与 `jwtToken` 存入 `localStorage`，时效约为 30 分钟。

## 2. 课件完成与入库结算链路
微伴平台课件由独立播放器域（`mcwk.mycourse.cn`）承载：
- **微伴列表页** (`weiban.mycourse.cn/#/course`) $\xrightarrow{navToDetail}$ 打开 `mcwk.mycourse.cn/course/{courseCode}/{courseCode}.html`（早期版本入口为 `index.html`，后改为以课程代码命名的页面，见 Issue #1）。
- **课件学习与微测验**：
  - 视频类：监听 HTML5 Video 的播放与时长。
  - 交互类：触发页面翻页与课后微测验 `saveExamQuestion`。
- **课件结束通知**：调用 `finishWxCourse()` $\rightarrow$ `$.ajax(/pharos/usercourse/v2/{userCourseId}.do)`。
- **评论与最终落库**：播放器重定向到微伴评价页 `weiban.mycourse.cn/#/wk/comment`，执行 `comp.backProject()` 触发数据库事务，正式更新 `finished = 1`。

## 3. 防风控与异常规避策略
微伴平台具备完善的行为检测算法：
- **701 异常码（学习行为异常）**：若短时间内密集完成超过 15 门微课，服务端会判定为机器批量刷课并施加 1 小时的临时保护性锁定。
- **最佳防风控节奏**：
  - 单门课程交互时长保留 **45 ~ 60 秒**。
  - 单次批次执行 **10 ~ 12 门** 课程后休眠 3~5 分钟。
  - 模拟真实鼠标点击与页面失焦事件伪造，避免触发后台前端埋点报警。
