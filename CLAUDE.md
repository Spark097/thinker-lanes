# thinker-lanes

开工先读 `GOALS.md`，再看 `QUESTIONS.md` 和 `PARTS.md`。

## 流程

1. 没定的事先写进 `QUESTIONS.md` 的“待定”，问用户；用户答了移到“已定”。
2. 实现。新的视觉符号先在 `PARTS.md` 登记，再上图。
3. `npm test`：单元测试 + Playwright 截图（写到 `out/shots/`）。
4. 评审：把截图交给 `design-reviewer` 子代理，按 GOALS.md 第 7 节打分；最多改 2 轮。
5. 汇报：做了什么、评审结果、需要人来判断的事。

## 规矩

- 没有构建步骤。`web/` 是站点根目录，推到 `main` 由 `.github/workflows/pages.yml` 发布。
- `web/engine/` 是通用代码：不许写死年份、流派名（有测试守着）。数据全在 `web/packs/<id>/pack.json`。
- 第三方库原样放进 `web/vendor/`，能不用就不用。
- 禁止提交密钥、令牌、密码。
