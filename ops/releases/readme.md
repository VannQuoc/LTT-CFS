# Manifest phát hành

Mỗi PR phát hành thêm một file `vX.Y.Z.json` từ artifact `release-manifest` của `release-images` trên `main`. Tag SSH ký commit sau khi PR đã qua staging và được merge. Manifest gồm digest của PostgreSQL, sample, settings, Identity, Gateway và web, cùng fingerprint migration của ba database ứng dụng. Xem [runbook](../runbooks/release.md).
