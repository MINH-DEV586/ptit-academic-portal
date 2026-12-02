# Cổng thông tin sinh viên PTIT

Dự án môn **Tích hợp hệ thống**, Chủ đề 04: tích hợp ứng dụng qua REST API và cổng thông tin Portal. Người dùng đăng nhập, tra cứu theo mã sinh viên và xem hồ sơ, bảng điểm, học phí trong cùng một giao diện. Hệ thống sử dụng Node.js, Express, SQLite và Docker Compose.

## 1. Kiến trúc tổng thể

~~~mermaid
flowchart LR
    U[Trình duyệt] --> G[Gateway 8080]
    G --> UI[Frontend 5004]
    G --> AU[Auth 5003]
    G --> P[Portal 5000]
    G --> A[Academic 5001]
    G --> F[Finance 5002]
    P -->|REST JSON| A
    P -->|REST JSON| F
    AU --- DU[(auth.db)]
    A --- DA[(academic.db)]
    F --- DF[(finance.db)]
~~~

| Thành phần | Cổng | Mã nguồn | Trách nhiệm |
|---|---:|---|---|
| Gateway | 8080 | [gateway/server.js](gateway/server.js) | Phục vụ một địa chỉ chung, kiểm tra JWT, định tuyến và giới hạn tần suất. |
| Frontend | 5004 | [frontend/public](frontend/public/) | Hiển thị đăng nhập, tổng quan, bảng điểm theo học kỳ, học phí và trạng thái dịch vụ. |
| Auth | 5003 | [auth-service](auth-service/) | Quản lý tài khoản, kiểm tra mật khẩu bcrypt và cấp JWT. |
| Portal | 5000 | [portal/server.js](portal/server.js) | Kiểm tra quyền, gọi các API nghiệp vụ và tổng hợp kết quả. |
| Academic | 5001 | [src](src/) | Quản lý hồ sơ, lớp, ngành, môn học, điểm, GPA và tín chỉ. |
| Finance | 5002 | [finance-api](finance-api/) | Quản lý học phí, công nợ và lịch sử thanh toán mô phỏng. |

Mã nguồn nằm trong một **monorepo**. Mỗi dịch vụ có tiến trình và Dockerfile riêng. Compose chỉ publish cổng **8080** lên máy. Các cổng 5000–5004 phục vụ kết nối trong mạng Docker. Trình duyệt mở [http://localhost:8080](http://localhost:8080/) để sử dụng hệ thống.

### Cơ sở dữ liệu và quyền truy cập

- **Auth** sở hữu `auth.db` với thông tin tài khoản, vai trò và mật khẩu đã băm.
- **Academic** sở hữu `academic.db` với dữ liệu sinh viên và kết quả học tập.
- **Finance** sở hữu `finance.db` với hóa đơn và giao dịch học phí.

Mỗi database có volume riêng trong [docker-compose.yml](docker-compose.yml). Academic và Finance dùng chung mã nghiệp vụ `studentId` để liên kết kết quả. Portal lấy dữ liệu qua HTTP, ghép theo mã sinh viên và trả một JSON tổng hợp. Gateway và Portal hoạt động không cần kết nối SQLite.

Khi đăng nhập, Auth cấp JWT. Frontend gửi token bằng header `Authorization: Bearer <token>`. Gateway kiểm tra JWT, còn API nghiệp vụ kiểm tra thêm quyền truy cập dữ liệu. Sinh viên chỉ xem được hồ sơ của mình. Quản trị viên học vụ và tài chính chỉ truy cập dữ liệu thuộc phạm vi được cấp quyền.

## 2. Tích hợp hệ thống được áp dụng ở đâu?

| Vị trí | Cách tích hợp | Minh chứng trong mã |
|---|---|---|
| Frontend → Gateway | Gửi HTTP request cùng origin, đọc JSON response và hiển thị dữ liệu. | [frontend/public/app.js](frontend/public/app.js) |
| Gateway → Auth, Portal, Academic, Finance | Dùng API Gateway để chuyển tiếp theo đường dẫn và giữ một đầu mối cho frontend. | [gateway/server.js](gateway/server.js) |
| Portal → Academic và Finance | **API Composition**. Hai REST API trả dữ liệu học vụ và tài chính độc lập. Portal gọi song song rồi ghép hai kết quả theo mã sinh viên. | [portal/server.js](portal/server.js) |
| Frontend → Người dùng | **Tích hợp hiển thị**. Trang tổng quan trình bày hồ sơ, điểm và học phí trong các khu vực riêng, kể cả khi một phần dữ liệu bị thiếu. | [frontend/public/index.html](frontend/public/index.html) |

Luồng cần trình bày khi bảo vệ là **Portal gọi hai REST API độc lập**. Đây là điểm áp dụng *Application Interface Integration*: các dịch vụ trao đổi theo hợp đồng HTTP và JSON, trong khi từng dịch vụ quản lý dữ liệu của mình.

| Cách tích hợp | Áp dụng vào bài toán |
|---|---|
| Truy cập trực tiếp cơ sở dữ liệu | Một ứng dụng sẽ phải mở cả hai database và đọc bảng của mỗi miền. Cách này phụ thuộc vào schema và quyền truy cập của từng database. |
| Tích hợp qua REST API | Portal gọi endpoint của Academic và Finance. Mỗi dịch vụ phụ trách truy vấn, xác thực và định dạng dữ liệu của miền mình. |
| Tích hợp hiển thị tại Portal | Frontend dùng dữ liệu tổng hợp để người dùng xem kết quả học tập và học phí từ một trang. |

### Ví dụ luồng tra cứu

~~~mermaid
sequenceDiagram
    actor U as Sinh viên
    participant G as Gateway
    participant P as Portal
    participant A as Academic
    participant F as Finance
    U->>G: GET /api/v1/portal/students/SV2022001
    G->>P: Chuyển tiếp JWT và X-Correlation-ID
    par Lấy hồ sơ và điểm
        P->>A: GET /api/v1/students/SV2022001/academic
        A-->>P: JSON hồ sơ, kết quả và GPA
    and Lấy học phí
        P->>F: GET /api/v1/tuition/SV2022001
        F-->>P: JSON hóa đơn và công nợ
    end
    P-->>G: JSON có academic, finance, partial và errors
    G-->>U: HTTP 200 và kết quả tổng hợp
~~~

Portal kiểm tra mã dạng `SV` và 7 chữ số, sau đó gửi hai request đồng thời bằng `Promise.allSettled`. Mỗi lời gọi có thời gian chờ mặc định 3 giây. Nếu Finance bị gián đoạn và Academic vẫn trả dữ liệu, Portal trả HTTP `200` với `partial: true`. Giao diện vẫn hiển thị bảng điểm và báo lỗi ở phần học phí. Khi cả hai nguồn đều gián đoạn, luồng demo trả `503`. Mã `X-Correlation-ID` đi cùng request để đối chiếu log ở từng dịch vụ.

## 3. Endpoint để trình diễn

Các đường dẫn sau được gọi qua Gateway tại `http://localhost:8080`.

| HTTP method | Endpoint | Kết quả |
|---|---|---|
| POST | `/api/v1/auth/login` | Nhận JSON có `studentId`, `password` và trả JWT. |
| GET | `/api/v1/academic/students/SV2022001/results` | Bảng điểm. |
| GET | `/api/v1/finance/tuition/SV2022001/summary` | Học phí theo kỳ và công nợ. |
| GET | `/api/v1/portal/students/SV2022001` | Kết quả tổng hợp từ Academic và Finance. |
| GET | `/api/v1/system/status` | Trạng thái và thời gian phản hồi của các dịch vụ. |

Trong Postman, mở request tra cứu tổng hợp để chỉ ra **method GET**, **endpoint**, **mã sinh viên trong URL**, **header Authorization**, **HTTP status** và **JSON response**. Chạy lượt thành công `200`, mã sai định dạng `400` và mã hợp lệ nhưng không tồn tại `404`. Dùng tài khoản quản trị hệ thống cho hai lượt kiểm tra mã sai và mã không tồn tại để tránh bị giới hạn bởi quyền sở hữu hồ sơ.

## 4. Cài đặt và chạy

Cần Node.js 22.13+ và Docker Desktop có Compose. Tại thư mục gốc dự án:

~~~powershell
npm ci
node portal/setup-demo.js
docker compose up --build -d
docker compose ps
~~~

Chạy script tạo tài khoản khi chưa có `.env`, rồi lưu mật khẩu được in trong terminal. Nếu đã có `.env`, dùng cấu hình và tài khoản đã thiết lập. Xem [.env.example](.env.example) để biết các biến môi trường. Mở [cổng thông tin PTIT](http://localhost:8080/) sau khi các container báo `healthy`.

### Chạy trực tiếp bằng Node.js

Sau khi cài dependencies và cấu hình `.env`, mở mỗi lệnh trong một terminal tại thư mục gốc.

| Dịch vụ | Lệnh |
|---|---|
| Academic | `npm start` |
| Finance | `npm run start:finance` |
| Auth | `npm run start:auth` |
| Portal | `npm run start:portal` |
| Frontend | `npm run start:frontend` |
| Gateway | `npm run start:gateway` |

## 5. Kiểm thử và trình diễn

1. Nhập [Postman collection](postman/PTIT-Portal-Demo.postman_collection.json) và [Postman environment](postman/PTIT-Local.postman_environment.json), chọn môi trường local và điền mật khẩu demo.
2. Chạy thư mục **Normal operation**. Dùng sinh viên mẫu `SV2022001` để thấy cả bảng điểm và học phí.
3. Chạy `docker compose stop finance`, rồi tra cứu lại để trình diễn phản hồi một phần. Chạy `docker compose start finance` để khôi phục. Nếu circuit breaker đang mở, đợi hết khoảng chờ mặc định 5 giây trước khi tra cứu lại.
4. Chạy `npm test` để kiểm tra tự động. Kết quả đã ghi nhận gồm 46 bài kiểm thử Node và 18 kiểm tra Newman đều đạt. Xem [báo cáo kiểm thử](TEST_REPORT.md) và [kịch bản demo đầy đủ](docs/PORTAL.md).

## Tài liệu liên quan

- [Sơ đồ kiến trúc, ERD và đối chiếu yêu cầu môn học](SYSTEM_ARCHITECTURE.md)
- [API qua Gateway](API_DOCUMENTATION.md) và [API CRUD Academic](docs/API.md)
- [Audit và kế hoạch chuyển đổi](PROJECT_AUDIT.md)
