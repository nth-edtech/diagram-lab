# diagram-lab

## Mục tiêu nghiên cứu

Tìm hiểu và thử nghiệm các cách dựng hình phục vụ bài giảng và bài tập toán, vật lý.

- **Toán:** Dựng hình hình học theo các ràng buộc như song song, vuông góc và tiếp tuyến. Khảo sát cách cập nhật hình khi kéo các điểm và cách biểu diễn đồ thị hàm số.
- **Vật lý:** Vẽ vectơ, sơ đồ lực và đường truyền tia sáng. Khảo sát cách cập nhật hình khi thay đổi vị trí, góc hoặc độ lớn.

Các thử nghiệm tập trung vào độ chính xác của hình và khả năng chỉnh sửa theo dữ kiện của bài toán.

## Chạy local

Cần Node.js 22.12 trở lên và Corepack. Ứng dụng dùng Vite, React, TypeScript và JSXGraph.

```sh
corepack yarn install
corepack yarn dev
```

Mở [http://localhost:5180](http://localhost:5180).

- **Đường cao tam giác** cho phép kéo đỉnh A hoặc chỉnh vị trí bằng thanh trượt. H tự cập nhật trên đường thẳng BC, kể cả khi nằm ngoài đoạn BC.
- **Mặt phẳng nghiêng** cho phép đổi góc của mặt dốc không ma sát và quan sát trọng lực, phản lực cùng thành phần trọng lực dọc dốc. Mũi tên được vẽ theo độ lớn tính từ cùng một tỉ lệ.

Chạy `corepack yarn test` để kiểm tra phép phân tích lực và `corepack yarn build` để kiểm tra kiểu dữ liệu và tạo bản build.
