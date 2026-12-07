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

- **Tự vẽ** có công cụ **Điểm** để tạo điểm bằng cách nhấp đúp hoặc chạm hai lần vào vùng vẽ. Chọn điểm đầu, rồi giữ **Shift** để hiện nét xem trước theo con trỏ. Mỗi lần nhấp chuột trái khi đang giữ **Shift** sẽ chốt một đoạn và dùng đầu mút vừa chốt làm điểm đầu tiếp theo. Thả **Shift** để hủy nét xem trước, các đoạn đã chốt vẫn được giữ. **Ctrl+Z** hoàn tác đoạn vừa chốt. Nếu vẫn giữ **Shift**, nét xem trước quay về đầu mút trước đó để vẽ tiếp. Cũng có thể nhấp chuột phải thường hoặc chạm vào điểm rồi chọn **Kéo thành đoạn thẳng**. Kéo hoặc bấm điểm cuối. Nếu điểm cuối đã có, đoạn thẳng dùng chung điểm đó. Khi rê sát một đoạn có sẵn, đầu mút xem trước bám theo vị trí con trỏ trên đoạn. Nếu rê gần trung điểm, chân vuông góc hoặc chỗ phân giác trong cắt đoạn, nét xem trước bắt vào vị trí đó và hiện nhãn. Phân giác cần hai đoạn gặp nhau ở điểm đầu. Rê lên đoạn để hiện đường thẳng mờ. Rê dọc đường mờ qua đầu mút rồi nhấp đúp để thêm điểm thẳng hàng, hoặc nhấp một lần để chốt đầu mút khi đang vẽ đoạn. Nếu đường mờ cắt một đường khác, rê gần chỗ cắt để bắt giao điểm. Điểm đã chốt cập nhật theo cả hai đường. Chọn đoạn để mở danh sách **Đoạn trên đường thẳng**. Ba điểm A, B, C cho ba đoạn AB, AC và BC. Chọn **Cho điểm trượt** để bật trượt độc lập cho đường chỉ có hai đầu mút. Các điểm trượt độc lập trên cùng đường, kể cả khi đổi thứ tự. Trung điểm, chân vuông góc, phân giác và vị trí tạo tam giác cân hiện dưới dạng gợi ý khi kéo. Giữ **Shift** lúc thả nếu muốn đặt điểm đúng vị trí gợi ý. Khi chốt tam giác cân, mỗi cạnh bằng nhau có một vạch. Góc vuông và các cặp góc bằng nhau có ký hiệu tự cập nhật khi kéo hình. Đoạn nối di chuyển theo đầu mút và vị trí mới được lưu cùng bản vẽ. Nhấp đúp điểm có sẵn để đổi tên điểm. Tên điểm được lưu cùng bản vẽ.
- Bấm một điểm để chọn. Điểm đang chọn lớn hơn, đổi màu và có tên in đậm. Nhấn **Delete** hoặc **Xóa điểm** để xóa điểm cùng các hình phụ thuộc. Bấm một đoạn thẳng để chọn và nhấn **Delete** để xóa đoạn cùng các đường dựng dựa trên nó. Hai đầu mút vẫn giữ lại. Dùng **Hoàn tác** ngay sau khi xóa để khôi phục.
- Vẽ **Đường tròn** bằng cách kéo từ tâm ra mép. Với **Song song** hoặc **Vuông góc**, chọn một đoạn hoặc đường chuẩn rồi chọn điểm đi qua. Trong công cụ **Điểm**, kéo một điểm có sẵn để di chuyển. **Lưu hình** tải tệp JSON, **Mở tệp** khôi phục hình cùng các quan hệ dựng hình.
- **Đường cao tam giác** cho phép kéo đỉnh A hoặc chỉnh vị trí bằng thanh trượt. H tự cập nhật trên đường thẳng BC, kể cả khi nằm ngoài đoạn BC.
- **Mặt phẳng nghiêng** cho phép đổi góc của mặt dốc không ma sát và quan sát trọng lực, phản lực cùng thành phần trọng lực dọc dốc. Mũi tên được vẽ theo độ lớn tính từ cùng một tỉ lệ.

Chạy `corepack yarn test` để kiểm tra phép phân tích lực và `corepack yarn build` để kiểm tra kiểu dữ liệu và tạo bản build.
