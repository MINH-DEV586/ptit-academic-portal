# Trình diễn cổng thông tin PTIT

Khởi động theo [README](../README.md). Mở http://localhost:8080 và đăng nhập bằng tài khoản sinh viên tổng hợp SV2022001. Khi dữ liệu mẫu chưa thay đổi, hồ sơ có GPA hệ 4 là 3,62. Finance có hai kỳ học phí, đã đóng 5.000.000 đồng và còn 25.000.000 đồng.

1. Xem hồ sơ, bảng điểm, học phí, lịch sử giao dịch và trạng thái sáu dịch vụ.
2. Đăng nhập lần lượt bằng ACADEMIC, FINANCE và ADMIN. ACADEMIC xem danh sách và hồ sơ học tập. FINANCE xem hóa đơn và ghi nhận một giao dịch mô phỏng. ADMIN xem tài khoản và có quyền liên miền.
3. Trong Postman, nhập [collection](../postman/PTIT-Portal-Demo.postman_collection.json) và [environment](../postman/PTIT-Local.postman_environment.json). Điền mật khẩu demo trong môi trường cục bộ, chọn môi trường PTIT Local Gateway rồi chạy thư mục Normal operation.
4. Chạy từng request trong thư mục fault drills khi đã tạo đúng trạng thái bên dưới. Giữ token ADMIN từ thư mục Normal operation.
5. So sánh correlation ID trong response với log JSON từ docker compose logs gateway portal academic finance.

| Thao tác trước khi gửi request | Kết quả |
|---|---|
| docker compose stop finance | HTTP 200, giữ Academic và báo Finance gián đoạn |
| docker compose start finance, chờ healthy, rồi docker compose stop academic | HTTP 200, giữ Finance và báo Academic gián đoạn |
| docker compose stop academic finance | HTTP 503, có lỗi từ hai nguồn |
| docker compose start academic finance, chờ healthy, rồi docker compose restart portal và docker compose pause academic | HTTP 200, giữ Finance và báo Academic timeout. Chạy docker compose unpause academic để tiếp tục. |
| Khôi phục hai nguồn, đợi ít nhất 5 giây nếu circuit đang mở | HTTP 200, partial=false |
| Chạy các service trực tiếp và hướng riêng Portal tới fixture bên dưới | HTTP 200, giữ Finance và báo INVALID_UPSTREAM_RESPONSE |

Để mô phỏng phản hồi sai cấu trúc khi chạy trực tiếp, mở terminal và chạy fixture sau. Nó phản hồi từ loopback với mã sinh viên sai định dạng.

~~~sh
node -e "require('node:http').createServer((q,r)=>{r.setHeader('Content-Type','application/json');r.end(JSON.stringify({success:true,data:{studentId:'invalid'}}))}).listen(5091,'127.0.0.1')"
~~~

Chạy lại Portal với ACADEMIC_API_URL=http://127.0.0.1:5091. Khi hoàn tất, bỏ override để Portal tiếp tục gọi Academic thật.
