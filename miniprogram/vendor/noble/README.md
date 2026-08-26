# Noble 密码模块的本地构建副本

本目录由项目固定依赖生成，只包含 V0 使用到的 CommonJS 模块。不要手工修改其中算法代码。

- `@noble/ciphers@1.3.0`：MIT
- `@noble/hashes@1.8.0`：MIT
- 来源、用途和审计边界见仓库根目录 `THIRD_PARTY_NOTICES.md`

源文件使用各包已发布的原始文件；测试会逐文件核对 SHA-256，防止无记录漂移。

微信 Worker 只能引用 `workers` 目录内的 JS 文件，因此 scrypt 依赖闭包另有一份字节一致的副本位于 `miniprogram/workers/vendor/noble/hashes/`。该目录只放 JS，不放 README 或其他静态文件。
