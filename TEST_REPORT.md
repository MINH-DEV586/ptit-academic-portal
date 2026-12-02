# Kết quả xác minh

| Kiểm thử đã chạy | Kết quả |
|---|---|
| npm test với Node.js 22.14 và kết nối loopback | 46 qua, 0 lỗi |
| docker compose config --quiet | Hợp lệ |
| docker compose up --build -d --wait trong project xác minh riêng | 6 image build thành công, 6 container đạt health check |
| Gateway qua cổng 8080 | Đăng nhập bằng tài khoản mẫu, GPA 3,62, công nợ 25.000.000 đồng, correlation ID và trạng thái 6 dịch vụ |
| Docker fault drill | Finance dừng, Academic dừng, cả hai dừng trả 503, Academic bị pause trả timeout trong phản hồi một phần, sau đó phục hồi |
| Newman, thư mục Normal operation | 11 request, 18 assertion, 0 lỗi |
| Trình duyệt | Đăng nhập sinh viên, render GPA, học phí, lịch sử thanh toán và trạng thái 6 dịch vụ |
| node --check frontend/public/app.js và git diff --check | Thành công |

Bộ test tự động bao gồm CRUD và tính GPA, giao dịch Finance và trùng mã giao dịch, lưu tài khoản Auth sau khi mở lại database, xác thực/phân quyền theo miền, kiểm tra sở hữu database, lookup thành công, mã sai, mã không tồn tại, gián đoạn từng nguồn, hai nguồn gián đoạn, timeout, payload sai cấu trúc, circuit breaker, phục hồi và correlation ID đi qua Gateway, Portal, Academic, Finance.

Lần chạy baseline trong sandbox có 12 unit test qua và 29 test HTTP gặp lỗi EACCES loopback. Kết quả cuối dùng quyền chạy loopback để thực hiện các request thật. Newman chạy thư mục Normal operation. Các tình huống trong thư mục fault drills đã được kiểm tra bằng Docker và bộ test Node, có bước tái hiện trong [hướng dẫn demo](docs/PORTAL.md).
