# 来源

`lib/merge.mjs` 和 `scripts/lib/dedupe.mjs` 原样复制自 [wenshen111/career-feed](https://github.com/wenshen111/career-feed) 的 main（提交 40fdb4e）。

为什么复制而不是直接从 raw.githubusercontent.com 引用：raw 链接返回 `text/plain` + `nosniff`，浏览器不允许当 ES module 加载。

career-feed 那边改了合并规则，要把这两个文件重新复制过来（目录结构保持一致，merge.mjs 里的相对路径才对得上）。
