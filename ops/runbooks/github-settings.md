# Thiết lập GitHub cho repo public

Áp dụng cho `VannQuoc/LTT-CFS` theo Plan 3 §9 bước 0. Chủ dự án kiểm tra các thiết lập sau mỗi quý.

- Trong **Settings → Actions → General**, đặt **Workflow permissions** ở chế độ chỉ đọc. Chọn **Require approval for all external contributors**. Chỉ cho phép action của GitHub và action đã duyệt. Workflow dùng runner chuẩn của GitHub và ghim action theo SHA đầy đủ.
- Trong **Settings → Advanced Security**, bật **Secret scanning**, **Push protection** và **Dependabot alerts**. Bật **Dependency graph** để Dependabot có dữ liệu. Các thiết lập này được quản lý ở cấp repo. [Hướng dẫn của GitHub](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-security-and-analysis-settings-for-your-repository)
- CodeQL chạy với bộ truy vấn mặc định cho JavaScript và TypeScript trong `agent-kit.yml`. Dùng cấu hình nâng cao qua workflow đã ghim SHA. Nếu repo đang dùng **Default setup** của CodeQL, tắt chế độ đó trước khi bật workflow để tránh hai cấu hình cùng tải kết quả lên. [Hướng dẫn CodeQL của GitHub](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/configure-code-scanning/configuring-advanced-setup-for-code-scanning)
