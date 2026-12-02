# API qua Gateway

Base URL mặc định là http://localhost:8080. Gửi JWT qua Authorization: Bearer <token>. Phản hồi thành công có success và data. Phản hồi lỗi có success: false và error.code, error.message, error.details khi có.

| Phương thức và đường dẫn | Quyền |
|---|---|
| POST /api/v1/auth/login | Công khai, có giới hạn tần suất |
| GET, POST /api/v1/auth/accounts | SYSTEM_ADMIN |
| GET /api/v1/academic/students | ACADEMIC_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/academic/students/{studentCode} | Chủ hồ sơ, ACADEMIC_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/academic/students/{studentCode}/results | Như chi tiết sinh viên |
| GET /api/v1/academic/students/{studentCode}/summary | Như chi tiết sinh viên |
| POST, PUT, PATCH, DELETE /api/v1/academic/students/... | ACADEMIC_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/academic/{faculties,majors,classes,courses} | Có JWT |
| POST, PUT, PATCH, DELETE cho danh mục và điểm | ACADEMIC_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/finance/tuition/{studentCode} | Chủ hồ sơ, FINANCE_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/finance/tuition/{studentCode}/summary | Như chi tiết học phí |
| GET /api/v1/finance/payments/{studentCode} | Như chi tiết học phí |
| POST /api/v1/finance/payments | FINANCE_ADMIN hoặc SYSTEM_ADMIN |
| GET /api/v1/portal/students/{studentCode} | Chủ hồ sơ hoặc quản trị viên theo phạm vi |
| GET /api/v1/system/status | Có JWT |
| GET /health | Công khai |

Login nhận JSON với studentId và password, trả token, studentId và role. Tạo tài khoản nhận id, role và password. Mã sinh viên có dạng SV và 7 chữ số. Thanh toán mô phỏng nhận tuitionFeeId, amountPaid và transactionRef với số tiền nguyên dương bằng VND và mã giao dịch duy nhất. Xem [CRUD Academic](docs/API.md) để biết payload nghiệp vụ.

Gateway bỏ namespace academic và finance trước khi chuyển tiếp. Auth và Portal giữ nguyên đường dẫn. Các alias nghiệp vụ academic, grades, dashboard, payments/simulate và history tiếp tục hoạt động với prefix tương ứng.

Portal trả academic và finance, mỗi phần có status và data hoặc error. Cờ partial và mảng errors mô tả nguồn bị thiếu. Khi Finance gián đoạn, HTTP 200 chứa partial=true, academic.status=200 và finance.error.code=UPSTREAM_UNAVAILABLE. Quản trị viên miền chỉ nhận dữ liệu theo vai trò.

| HTTP | Trường hợp |
|---|---|
| 400 | Sai mã sinh viên hoặc payload |
| 401 | Token thiếu, sai hoặc hết hạn |
| 403 | Thiếu quyền miền hoặc truy cập hồ sơ sinh viên khác |
| 404 | Academic xác nhận sinh viên không tồn tại, hoặc Finance thiếu dữ liệu học phí |
| 409 | Giao dịch hoặc tài khoản trùng |
| 429 | Vượt giới hạn tần suất |
| 500 | Lỗi nội bộ |
| 502 | Gateway không kết nối được upstream hoặc Portal nhận phản hồi sai cấu trúc khi cả hai miền thiếu dữ liệu |
| 503 | Toàn bộ nguồn được phép truy cập gián đoạn |
| 504 | Quá thời gian xử lý khi thiếu dữ liệu từ cả hai miền |

Gateway và các dịch vụ trả X-Correlation-ID. Client có thể gửi ID 1–64 ký tự gồm chữ cái, số hoặc dấu gạch ngang. Mỗi service có GET /health trên mạng nội bộ.
