# Kiến trúc hệ thống

## Phân vùng dịch vụ

~~~mermaid
flowchart LR
    Browser[Trình duyệt] --> Gateway[API Gateway]
    Gateway --> Frontend[Frontend]
    Gateway --> Auth[Auth]
    Gateway --> Academic[Academic]
    Gateway --> Finance[Finance]
    Gateway --> Portal[Portal]
    Portal --> Academic
    Portal --> Finance
    Auth --- AuthDB[(auth.db)]
    Academic --- AcademicDB[(academic.db)]
    Finance --- FinanceDB[(finance.db)]
~~~

| Thành phần | Trách nhiệm | Dữ liệu sở hữu |
|---|---|---|
| Gateway | Entry point, JWT, CORS, giới hạn tần suất, route, timeout và trạng thái hệ thống | Không |
| Auth | Bootstrap, đăng nhập, băm bcrypt, phát JWT, danh sách và tạo tài khoản | accounts |
| Academic | Hồ sơ, khoa, ngành, lớp, môn, điểm, GPA và tín chỉ | faculties, majors, classes, students, courses, grades |
| Finance | Hóa đơn theo kỳ, công nợ, lịch sử và giao dịch mô phỏng | tuition_fees, payments |
| Portal | Kiểm tra quyền, gọi song song, xác thực cấu trúc, tổng hợp dữ liệu | Không |
| Frontend | Đăng nhập, tra cứu, học vụ, học phí, giao dịch, quản trị và trạng thái | Phiên trình duyệt trong bộ nhớ |

## Giao tiếp giữa dịch vụ

~~~mermaid
flowchart LR
    Client -->|HTTPS khi triển khai sau TLS| Gateway
    Gateway -->|POST login| Auth
    Gateway -->|GET dashboard + JWT + correlation ID| Portal
    Portal -->|GET academic + JWT + correlation ID| Academic
    Portal -->|GET tuition + JWT + correlation ID| Finance
    Gateway -. GET /health .-> Auth
    Gateway -. GET /health .-> Academic
    Gateway -. GET /health .-> Finance
    Gateway -. GET /health .-> Portal
    Gateway -. GET /health .-> Frontend
~~~

**API Gateway** tập trung các tác vụ giao vận và bảo vệ biên. Auth cấp JWT một giờ, có issuer và audience cố định. Các API kiểm tra token và vai trò tại nơi dữ liệu được đọc hoặc ghi. SYSTEM_ADMIN có các quyền xuyên miền. ACADEMIC_ADMIN và FINANCE_ADMIN có quyền trong từng miền. STUDENT chỉ được đọc hồ sơ có mã trùng với subject của token.

**Database per Service** được thực hiện bằng ba file SQLite với ba volume trong Compose. Mỗi database chỉ được mount vào container sở hữu. Mã sinh viên là định danh nghiệp vụ dùng chung. Finance lưu mã sinh viên dưới dạng chuỗi trong hóa đơn và chỉ dùng khóa ngoại ở nội bộ database Finance.

## Tra cứu thành công

~~~mermaid
sequenceDiagram
    actor User
    participant G as Gateway
    participant P as Portal
    participant A as Academic
    participant F as Finance
    User->>G: GET /api/v1/portal/students/{code}
    G->>P: JWT + correlation ID
    par Học tập
        P->>A: GET /api/v1/students/{code}/academic
        A-->>P: 200 hồ sơ, điểm và GPA
    and Học phí
        P->>F: GET /api/v1/tuition/{code}
        F-->>P: 200 hóa đơn và công nợ
    end
    P-->>G: 200 partial=false
    G-->>User: Dữ liệu tổng hợp
~~~

## Lỗi một phần

~~~mermaid
sequenceDiagram
    actor User
    participant G as Gateway
    participant P as Portal
    participant A as Academic
    participant F as Finance
    User->>G: Tra cứu
    G->>P: Route Portal
    par Học tập
        P->>A: GET hồ sơ
        A-->>P: 200
    and Học phí
        P->>F: GET học phí
        F--xP: Timeout hoặc mất kết nối
    end
    P-->>G: 200 partial=true + lỗi Finance
    G-->>User: Hồ sơ học tập + trạng thái học phí
~~~

Portal dùng Promise.allSettled và tối đa 3 giây cho mỗi lần gọi theo mặc định. Circuit breaker của từng nguồn mở sau ba lỗi liên tiếp và cho một request thăm dò sau khoảng chờ mặc định 5 giây. Các lỗi timeout, mất kết nối và payload không hợp lệ có mã riêng. Trình duyệt cho phép người dùng gửi lại khi cần. Mỗi lần tổng hợp chỉ gửi một GET tới mỗi nguồn được phép để giữ ngân sách thời gian và giảm tải khi nguồn đang gặp sự cố.

## Xác thực

~~~mermaid
sequenceDiagram
    actor User
    participant G as Gateway
    participant A as Auth
    participant DB as Auth SQLite
    participant S as Business Service
    User->>G: POST login
    G->>A: Forward credentials
    A->>DB: Tìm hash và vai trò
    DB-->>A: Account
    A->>A: bcrypt và ký JWT
    A-->>G: Access token
    G-->>User: Access token
    User->>G: Bearer JWT
    G->>G: Xác minh chữ ký
    G->>S: Bearer JWT
    S->>S: Xác minh quyền và mã sinh viên
    S-->>User: Phản hồi qua Gateway
~~~

## Triển khai

~~~mermaid
flowchart TB
    Host[Host port 8080] --> G
    subgraph Compose application network
        G[Gateway]
        G --> P[Portal]
        G --> UI[Frontend]
        G --> A[Auth]
        G --> X[Academic]
        G --> F[Finance]
        P --> X
        P --> F
        A --- AD[(auth-data)]
        X --- XD[(academic-data)]
        F --- FD[(finance-data)]
    end
~~~

Mỗi image có entry point và health check riêng. Các image build theo Dockerfile tại repo root hoặc thư mục dịch vụ và dùng package-lock.json chung. Mạng application nội bộ giữ các cổng của Auth, Portal, Frontend, Academic và Finance bên trong Compose. Chạy độc lập từng dịch vụ bằng npm hoặc build từng image với docker build -f <Dockerfile> . và truyền biến môi trường tương ứng.

## ERD Auth

~~~mermaid
erDiagram
    ACCOUNTS {
        string id PK
        string role
        string passwordHash
    }
~~~

## ERD Academic

~~~mermaid
erDiagram
    FACULTIES ||--o{ MAJORS : contains
    MAJORS ||--o{ CLASSES : contains
    CLASSES ||--o{ STUDENTS : enrolls
    STUDENTS ||--o{ GRADES : receives
    COURSES ||--o{ GRADES : awards
    STUDENTS {
        string student_id PK
        int class_id FK
    }
    GRADES {
        int id PK
        string student_id FK
        int course_id FK
        string semester
        float score
    }
    COURSES {
        int id PK
        int credits
    }
~~~

Xem [schema Academic chi tiết](docs/DATABASE.md).

## ERD Finance

~~~mermaid
erDiagram
    TUITION_FEES ||--o{ PAYMENTS : records
    TUITION_FEES {
        int id PK
        string studentId
        string semester
        int totalAmount
        string dueDate
        string status
    }
    PAYMENTS {
        int id PK
        int tuitionFeeId FK
        int amountPaid
        string paymentDate
        string transactionRef UK
    }
~~~

## So sánh mô hình tích hợp

| Mô hình | Cách kết nối | Đặc điểm |
|---|---|---|
| Database trực tiếp | Ứng dụng đọc schema của nhiều hệ thống | Có thể JOIN trực tiếp, phụ thuộc schema và quyền DB, khó rollout riêng |
| REST API | Portal gọi endpoint của mỗi domain | Chủ miền quản lý schema và quyền, phải xử lý timeout, lỗi và phiên bản hợp đồng |
| Tích hợp trình bày | Dashboard hiển thị các phần từ envelope Portal | Người dùng theo dõi kết quả trong một giao diện, từng phần giữ trạng thái và lỗi riêng |

## Đối chiếu yêu cầu môn học

| Yêu cầu | Minh chứng |
|---|---|
| Audit, migration và giữ nghiệp vụ | [Audit và các giai đoạn](PROJECT_AUDIT.md), CRUD Academic, SQLite Finance |
| Kiến trúc microservices, giao tiếp HTTP, triển khai độc lập | Sáu entry point, Dockerfile riêng, Compose và sơ đồ ở trên |
| API Gateway và phân quyền | [API](API_DOCUMENTATION.md), JWT, route, role và ownership tests |
| Database per Service | Ba schema, file SQLite và volume với quyền sở hữu riêng |
| API Composition và fault isolation | Portal gọi song song, envelope partial, circuit breaker và kịch bản kiểm thử |
| Health check, logging và tracing | GET /health, system/status và log JSON với correlation ID, timestamp và thời gian phản hồi |
| Frontend và luồng demo | Giao diện JavaScript hiện có được mở rộng, [kịch bản demo](docs/PORTAL.md) |
| Kiểm thử và Postman | [Báo cáo](TEST_REPORT.md), test tự động và [Postman](postman/) |
