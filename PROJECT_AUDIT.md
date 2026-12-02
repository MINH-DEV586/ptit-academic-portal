# Audit và kế hoạch chuyển đổi

Checkout ban đầu là một hệ thống dịch vụ phân tán đang triển khai dở. Academic, Finance và Portal có tiến trình Express riêng. Academic đã có CRUD sinh viên, khoa, ngành, lớp, môn học và điểm. Finance đã có học phí, lịch sử và giao dịch SQLite ngăn số tiền vượt công nợ. Portal đã tổng hợp hai API qua HTTP và phục vụ giao diện HTML/CSS/JavaScript. Academic và Finance đã có database riêng.

Các điểm phụ thuộc chính là cấu hình và middleware dùng chung trong cây thư mục Academic, login và tài khoản bootstrap nằm trong Portal, Dockerfile chung chứa cả ba tiến trình và các cổng nghiệp vụ được publish. Kiểm tra quyền ban đầu có hai vai trò ADMIN và STUDENT. Academic có bộ kiểm thử CRUD và unit test. Portal có kiểm thử kết quả học tập, học phí, thanh toán và lỗi một phần.

| Giai đoạn | Thay đổi và xác minh |
|---|---|
| 1. Audit | Kiểm tra manifest, route, controller, repository, schema, seed, giao diện và Compose. Baseline có 12 unit test qua và 29 test HTTP gặp giới hạn loopback. |
| 2. Hợp đồng | API_DOCUMENTATION.md và platform/access.js. Giữ envelope và định dạng mã sinh viên, thêm namespace và quyền theo miền. |
| 3. Academic và Finance | src/app.js, src/routes/student.routes.js, finance-api/src. Giữ CRUD, GPA, seed và giao dịch. Bổ sung alias và quyền miền. |
| 4. Portal | portal/server.js. Ghép REST API song song, kiểm tra phản hồi và phân loại lỗi. |
| 5. Gateway | gateway/server.js. Forward HTTP, kiểm tra JWT, giới hạn tần suất, CORS và timeout. |
| 6. Auth | auth-service, platform/access.js, portal/setup-demo.js. SQLite, bcrypt, JWT và quản lý tài khoản. |
| 7. Resilience và tracing | platform/runtime.js, portal/server.js, gateway/server.js. Log JSON, correlation ID, circuit breaker và kiểm tra trạng thái. |
| 8. Frontend | frontend. Tách giao diện có sẵn, thêm lịch sử thanh toán, trạng thái dịch vụ và quản trị theo vai trò. |
| 9. Container | Dockerfile của sáu dịch vụ, docker-compose.yml, .env.example. Ba volume, health check và một cổng public. |
| 10. Kiểm thử | test và postman. Test độc lập, HTTP xuyên Gateway, collection và environment. |
| 11. Tài liệu | README.md, SYSTEM_ARCHITECTURE.md, API_DOCUMENTATION.md, docs/PORTAL.md, TEST_REPORT.md. |
| 12. Xác minh | Kết quả chạy thực tế và phần chưa xác minh trong TEST_REPORT.md. |

Các image build từ repo root để dùng dependency lock chung. Hạ tầng dùng chung chứa HTTP utilities và kiểm tra JWT. Các service trao đổi dữ liệu nghiệp vụ qua HTTP.
