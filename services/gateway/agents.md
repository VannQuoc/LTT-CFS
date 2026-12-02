# AGENTS.md — Gateway

Gateway dùng bootstrap của `@ltt/service-kit`. Khai báo mọi biến môi trường
trong `src/env.ts` và cờ quyền trên mọi route. Gateway giao tiếp với service
đích qua hợp đồng HTTP hoặc NATS theo Plan 3 §3–4.
